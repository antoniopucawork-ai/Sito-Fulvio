import { createClient } from "@supabase/supabase-js";
import nodemailer from "nodemailer";
import { isSupabasePublicKey } from "./_lib/supabaseServiceHeaders.mjs";

const SINGLE_ADDRESS = /^[^\s@,;<>()[\]"\\]+@[^\s@,;<>()[\]"\\]+\.[^\s@,;<>()[\]"\\]+$/;
const BOOKING_EMAIL_FIELDS = "id,email,appointment_date,appointment_time,appointment_type";
const APPOINTMENT_TYPES = {
  video: "Videochiamata",
  studio: "Appuntamento in studio",
  azienda: "Appuntamento in azienda",
};

const json = (body, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function sendConfirmation(booking) {
  const mode = process.env.BOOKING_CONFIRMATION_EMAIL_MODE;
  if (mode !== "test" && mode !== "live") return "disabled";
  if (mode === "test" && String(booking.id) !== process.env.BOOKING_CONFIRMATION_TEST_BOOKING_ID) {
    return "disabled";
  }

  const from = process.env.BOOKING_CONFIRMATION_SMTP_USER?.trim();
  const appPassword = process.env.BOOKING_CONFIRMATION_SMTP_PASSWORD?.trim();
  const to = (mode === "test" ? process.env.BOOKING_CONFIRMATION_TEST_EMAIL : booking.email)?.trim();
  const senderConfigured = Boolean(from && SINGLE_ADDRESS.test(from));
  const recipientConfigured = Boolean(to && SINGLE_ADDRESS.test(to));
  if (!senderConfigured || !appPassword || !recipientConfigured) {
    console.error("Configurazione email di conferma incompleta.", {
      senderConfigured,
      passwordConfigured: Boolean(appPassword),
      recipientConfigured,
    });
    return "failed";
  }

  const [year, month, day] = booking.appointment_date.split("-");
  const subject = "Appuntamento confermato - Studio Martello";
  const text = [
    "Lo Studio Martello ha confermato il suo appuntamento.",
    "",
    `Data: ${day}/${month}/${year}`,
    `Ora: ${booking.appointment_time.slice(0, 5)} (ora italiana)`,
    `Modalità: ${APPOINTMENT_TYPES[booking.appointment_type] ?? "Da concordare con lo studio"}`,
    "",
    "Per informazioni o per chiedere una modifica, contatti lo studio:",
    "https://www.studiomartello.eu/contatti",
  ].join("\n");

  try {
    const transport = nodemailer.createTransport({
      host: "smtp.mail.me.com",
      port: 587,
      secure: false,
      requireTLS: true,
      auth: { user: from, pass: appPassword },
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 5000,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    const result = await transport.sendMail({
      from: { name: "Dott. Fulvio Martello", address: from },
      to: { name: "", address: to },
      envelope: { from, to: [to] },
      subject: mode === "test" ? `[TEST] ${subject}` : subject,
      text,
    });
    if (result.accepted?.length === 1) return "accepted";
    console.error("iCloud Mail non ha accettato l'email di conferma.");
  } catch (error) {
    const code = typeof error?.code === "string" && /^E[A-Z]{2,20}$/.test(error.code)
      ? error.code
      : null;
    const responseCode = Number.isInteger(error?.responseCode) &&
      error.responseCode >= 400 && error.responseCode <= 599 ? error.responseCode : null;
    console.error("Esito dell'email di conferma iCloud non verificabile.", { code, responseCode });
  }

  return "failed";
}

export default async function handler(request) {
  if (request.method !== "POST") return json({ message: "Metodo non consentito." }, 405);

  const supabaseUrl = process.env.SUPABASE_URL;
  const publicKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !isSupabasePublicKey(publicKey)) {
    return json({ message: "Servizio temporaneamente non disponibile." }, 503);
  }

  const authorization = request.headers.get("authorization");
  const token = authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return json({ message: "Accesso non autorizzato." }, 401);

  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > 1000) {
    return json({ message: "Richiesta troppo grande." }, 413);
  }
  let body;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return json({ message: "Dati JSON non validi." }, 400);
  }
  const { bookingId, confirmProposal } = body ?? {};
  if (!Number.isSafeInteger(bookingId) || bookingId <= 0 || typeof confirmProposal !== "boolean") {
    return json({ message: "Dati di conferma non validi." }, 400);
  }

  const supabase = createClient(supabaseUrl, publicKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      headers: { Authorization: `Bearer ${token}` },
      fetch: (input, options) => fetch(input, {
        ...options,
        redirect: "error",
        signal: AbortSignal.timeout(6000),
      }),
    },
  });

  const { data: identity, error: authError } = await supabase.auth.getUser(token);
  if (authError || !identity?.user?.id) return json({ message: "Sessione non valida." }, 401);

  const { data: activeAdmin, error: adminError } = await supabase.rpc("has_active_booking_admin_session");
  if (adminError || activeAdmin !== true) return json({ message: "Permessi insufficienti." }, 403);

  const now = new Date().toISOString();
  const { data, error } = confirmProposal
    ? await supabase.rpc("confirm_accepted_booking_proposal", { p_booking_id: bookingId })
    : await supabase.from("bookings").update({
      status: "confirmed",
      approved_by: identity.user.id,
      approved_at: now,
      updated_at: now,
    }).eq("id", bookingId).eq("status", "pending").select(BOOKING_EMAIL_FIELDS).maybeSingle();

  if (error?.code === "23P01") {
    return json({ message: "Impossibile confermare: esiste già un appuntamento confermato in questo orario." }, 409);
  }
  if (error?.code === "23514") {
    return json({ message: "La modifica non rispetta le regole del sistema di prenotazione." }, 409);
  }
  if (error) return json({ message: "Impossibile aggiornare la prenotazione." }, 502);
  if (!data?.id) {
    return json({ message: "La richiesta non è più in attesa oppure non è disponibile. Aggiorna l'elenco." }, 409);
  }

  // La RPC della proposta restituisce l'identificativo, quindi si rilegge l'orario definitivo.
  const booking = confirmProposal
    ? (await supabase.from("bookings").select(BOOKING_EMAIL_FIELDS)
      .eq("id", data.id).eq("status", "confirmed").maybeSingle()).data
    : data;

  const emailStatus = booking?.appointment_date && booking?.appointment_time
    ? await sendConfirmation(booking)
    : "failed";
  return json({ success: true, emailStatus });
}
