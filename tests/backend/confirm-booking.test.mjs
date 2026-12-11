import { afterEach, beforeEach, expect, test, vi } from "vitest";
import handler from "../../netlify/functions/confirm-booking.mjs";

const TOKEN = "synthetic-access-token";
const PUBLIC_KEY = "sb_publishable_synthetic";
const booking = {
  id: 7,
  email: "cliente@example.invalid",
  appointment_date: "2030-01-08",
  appointment_time: "15:30:00",
  appointment_type: "studio",
};

const request = (confirmProposal = false) => new Request("https://site.example.invalid/confirm-booking", {
  method: "POST",
  headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
  body: JSON.stringify({ bookingId: booking.id, confirmProposal, email: "arbitrario@example.invalid" }),
});

let activeAdmin;
let confirmed;
let bookingRequests;
let sentEmails;
let resendStatus;

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://supabase.example.invalid");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", PUBLIC_KEY);
  vi.stubEnv("BOOKING_CUSTOMER_EMAIL_MODE", "live");
  vi.stubEnv("BOOKING_SENDER_EMAIL", "prenotazioni@notifiche.example.invalid");
  vi.stubEnv("BOOKING_REPLY_TO_EMAIL", "studio@example.invalid");
  vi.stubEnv("RESEND_API_KEY", "synthetic-provider-key");
  activeAdmin = true;
  confirmed = false;
  sentEmails = [];
  bookingRequests = [];
  resendStatus = 200;

  vi.stubGlobal("fetch", vi.fn(async (input, options) => {
    const url = new URL(input);
    const headers = new Headers(options.headers);
    if (url.origin === "https://api.resend.com") {
      sentEmails.push({ headers, email: JSON.parse(options.body) });
      return Response.json(resendStatus === 200 ? { id: "email-test" } : {}, { status: resendStatus });
    }

    expect(url.origin).toBe("https://supabase.example.invalid");
    expect(headers.get("apikey")).toBe(PUBLIC_KEY);
    expect(headers.get("authorization")).toBe(`Bearer ${TOKEN}`);
    if (url.pathname === "/auth/v1/user") return Response.json({ id: "admin-test" });
    if (url.pathname === "/rest/v1/rpc/has_active_booking_admin_session") return Response.json(activeAdmin);
    bookingRequests.push({ url, options });
    if (url.pathname === "/rest/v1/rpc/confirm_accepted_booking_proposal") {
      expect(JSON.parse(options.body)).toEqual({ p_booking_id: booking.id });
      confirmed = true;
      return Response.json({ id: booking.id, status: "confirmed" });
    }
    expect(url.pathname).toBe("/rest/v1/bookings");
    expect(url.searchParams.get("id")).toBe("eq.7");
    if (options.method === "PATCH") {
      expect(url.searchParams.get("status")).toBe("eq.pending");
      expect(JSON.parse(options.body)).toMatchObject({ status: "confirmed", approved_by: "admin-test" });
      if (confirmed) return Response.json(null);
      confirmed = true;
      return Response.json(booking);
    }
    expect(url.searchParams.get("status")).toBe("eq.confirmed");
    return Response.json([{ ...booking, appointment_date: "2030-01-09", appointment_time: "10:00:00" }]);
  }));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("invia solo all'indirizzo salvato e non invia di nuovo dopo la prima conferma", async () => {
  expect(await (await handler(request())).json()).toEqual({ success: true, emailStatus: "accepted" });
  expect((await handler(request())).status).toBe(409);
  expect(sentEmails).toHaveLength(1);
  expect(sentEmails[0].email).toMatchObject({
    from: "prenotazioni@notifiche.example.invalid",
    to: [booking.email],
    reply_to: "studio@example.invalid",
  });
  expect(sentEmails[0].email.text).toContain("08/01/2030");
  expect(sentEmails[0].headers.get("idempotency-key")).toBe("booking-confirmation/7");
});

test("comunica l'orario definitivo dell'alternativa, non l'orario originario", async () => {
  expect(await (await handler(request(true))).json()).toEqual({ success: true, emailStatus: "accepted" });
  expect(sentEmails[0].email.text).toContain("09/01/2030");
  expect(sentEmails[0].email.text).toContain("10:00");
});

test("una sessione senza ruolo non può confermare né inviare", async () => {
  activeAdmin = false;
  expect((await handler(request())).status).toBe(403);
  expect(bookingRequests).toHaveLength(0);
  expect(sentEmails).toHaveLength(0);
});

test("un errore del provider lascia l'appuntamento confermato con esito email distinto", async () => {
  resendStatus = 503;
  const response = await handler(request());
  expect(await response.json()).toEqual({ success: true, emailStatus: "failed" });
  expect(confirmed).toBe(true);
});

test("in modalità test usa solo il simulatore Resend configurato", async () => {
  vi.stubEnv("BOOKING_CUSTOMER_EMAIL_MODE", "test");
  vi.stubEnv("BOOKING_CUSTOMER_TEST_EMAIL", "delivered+fixture@resend.dev");
  expect(await (await handler(request())).json()).toEqual({ success: true, emailStatus: "accepted" });
  expect(sentEmails[0].email.to).toEqual(["delivered+fixture@resend.dev"]);
});

test("in modalità test rifiuta una casella reale", async () => {
  vi.stubEnv("BOOKING_CUSTOMER_EMAIL_MODE", "test");
  vi.stubEnv("BOOKING_CUSTOMER_TEST_EMAIL", "casella@example.invalid");
  expect(await (await handler(request())).json()).toEqual({ success: true, emailStatus: "failed" });
  expect(sentEmails).toHaveLength(0);
});

test("senza Reply-To valido la conferma resta salvata e non parte alcuna email", async () => {
  vi.stubEnv("BOOKING_REPLY_TO_EMAIL", "");
  expect(await (await handler(request())).json()).toEqual({ success: true, emailStatus: "failed" });
  expect(sentEmails).toHaveLength(0);
});
