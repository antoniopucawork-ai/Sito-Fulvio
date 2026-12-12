import { isResendTestRecipient } from "./resendTestRecipient.mjs";
import { getResendConfiguration, sendResendEmail } from "./resendEmail.mjs";
import { supabaseServiceHeaders } from "./supabaseServiceHeaders.mjs";

export async function notifyBookingProposalResponse({ supabaseUrl, serviceKey, tokenHash, decision }) {
  const mode = process.env.BOOKING_NOTIFICATION_EMAIL_MODE;
  if (mode !== "test" && mode !== "live") return { status: "disabled" };

  const configuration = getResendConfiguration(mode);
  const recipient = process.env.BOOKING_NOTIFICATION_EMAIL;
  if (!configuration || !recipient || (mode === "test" && !isResendTestRecipient(recipient))) {
    return { status: "configuration_error" };
  }

  // Si leggono i dati solo dopo il successo della RPC che consuma il token.
  // Data e ora appartengono al token, anche se lo studio modifica poi la proposta.
  const endpoint = new URL("/rest/v1/booking_proposal_tokens", supabaseUrl);
  endpoint.searchParams.set("token_hash", `eq.${tokenHash}`);
  endpoint.searchParams.set("used_at", "not.is.null");
  endpoint.searchParams.set("select", "booking_id,proposed_date,proposed_time,bookings(first_name,last_name)");
  endpoint.searchParams.set("limit", "1");
  const response = await fetch(endpoint, {
    headers: supabaseServiceHeaders(serviceKey),
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) return { status: "lookup_failed" };
  const rows = await response.json();
  const proposal = Array.isArray(rows) && rows.length === 1 ? rows[0] : null;
  const customer = proposal?.bookings;
  if (!Number.isSafeInteger(proposal?.booking_id) ||
      typeof customer?.first_name !== "string" || typeof customer?.last_name !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(proposal?.proposed_date ?? "") ||
      !/^\d{2}:\d{2}/.test(proposal?.proposed_time ?? "")) {
    return { status: "lookup_failed" };
  }

  const accepted = decision === "accepted";
  const outcome = accepted ? "accettata" : "rifiutata";
  const [year, month, day] = proposal.proposed_date.split("-");
  const text = [
    `Il cliente ha ${outcome} la proposta di appuntamento alternativo.`,
    "",
    `Cliente: ${customer.first_name} ${customer.last_name}`,
    `Riferimento prenotazione: ${proposal.booking_id}`,
    `Data proposta: ${day}/${month}/${year}`,
    `Ora proposta: ${proposal.proposed_time.slice(0, 5)} (ora italiana)`,
    `Esito della risposta: proposta ${outcome}`,
    "",
    accepted
      ? "Occorre confermare definitivamente l'appuntamento dal gestionale."
      : "Può valutare una nuova disponibilità e inviare una nuova proposta dal gestionale.",
    "",
    "Gestionale: https://www.studiomartello.eu/admin",
  ].join("\n");

  return sendResendEmail(configuration, {
    to: recipient,
    subject: `Proposta ${outcome} dal cliente - Prenotazione ${proposal.booking_id}`,
    text,
    idempotencyKey: `booking-proposal-response/${tokenHash}`,
  });
}
