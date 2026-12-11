import { afterEach, beforeEach, expect, test, vi } from "vitest";
import handler from "../../netlify/functions/confirm-booking.mjs";

const smtp = vi.hoisted(() => ({ createTransport: vi.fn(), sendMail: vi.fn() }));
vi.mock("nodemailer", () => ({ default: { createTransport: smtp.createTransport } }));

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

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://supabase.example.invalid");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", PUBLIC_KEY);
  vi.stubEnv("BOOKING_CONFIRMATION_EMAIL_MODE", "live");
  vi.stubEnv("BOOKING_CONFIRMATION_SMTP_USER", "fulvio@icloud.com");
  vi.stubEnv("BOOKING_CONFIRMATION_SMTP_PASSWORD", "synthetic-app-password");
  activeAdmin = true;
  confirmed = false;
  smtp.createTransport.mockReset().mockReturnValue({ sendMail: smtp.sendMail });
  smtp.sendMail.mockReset().mockResolvedValue({ accepted: [booking.email] });
  bookingRequests = [];

  vi.stubGlobal("fetch", vi.fn(async (input, options) => {
    const url = new URL(input);
    const headers = new Headers(options.headers);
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
  expect(smtp.createTransport).toHaveBeenCalledWith(expect.objectContaining({
    host: "smtp.mail.me.com", port: 587, requireTLS: true,
    auth: { user: "fulvio@icloud.com", pass: "synthetic-app-password" },
  }));
  expect(smtp.sendMail).toHaveBeenCalledTimes(1);
  const message = smtp.sendMail.mock.calls[0][0];
  expect(message.from.address).toBe("fulvio@icloud.com");
  expect(message.envelope.to).toEqual([booking.email]);
  expect(message.text).toContain("08/01/2030");
});

test("comunica l'orario definitivo dell'alternativa, non l'orario originario", async () => {
  expect(await (await handler(request(true))).json()).toEqual({ success: true, emailStatus: "accepted" });
  expect(smtp.sendMail.mock.calls[0][0].text).toContain("09/01/2030");
  expect(smtp.sendMail.mock.calls[0][0].text).toContain("10:00");
});

test("una sessione senza ruolo non può confermare né inviare", async () => {
  activeAdmin = false;
  expect((await handler(request())).status).toBe(403);
  expect(bookingRequests).toHaveLength(0);
  expect(smtp.sendMail).not.toHaveBeenCalled();
});

test("un errore del provider lascia l'appuntamento confermato con esito email distinto", async () => {
  smtp.sendMail.mockRejectedValueOnce(new Error("Errore SMTP simulato"));
  const response = await handler(request());
  expect(await response.json()).toEqual({ success: true, emailStatus: "failed" });
  expect(confirmed).toBe(true);
});

test("in modalità test invia esclusivamente al destinatario configurato", async () => {
  vi.stubEnv("BOOKING_CONFIRMATION_EMAIL_MODE", "test");
  vi.stubEnv("BOOKING_CONFIRMATION_TEST_EMAIL", "collaudo@example.invalid");
  vi.stubEnv("BOOKING_CONFIRMATION_TEST_BOOKING_ID", String(booking.id));
  expect(await (await handler(request())).json()).toEqual({ success: true, emailStatus: "accepted" });
  expect(smtp.sendMail.mock.calls[0][0].envelope.to).toEqual(["collaudo@example.invalid"]);
});

test("se manca la password per app l'appuntamento resta confermato e non parte alcuna email", async () => {
  vi.stubEnv("BOOKING_CONFIRMATION_SMTP_PASSWORD", "");
  expect(await (await handler(request())).json()).toEqual({ success: true, emailStatus: "failed" });
  expect(smtp.createTransport).not.toHaveBeenCalled();
});

test("in modalità test non invia conferme per prenotazioni diverse da quella sintetica", async () => {
  vi.stubEnv("BOOKING_CONFIRMATION_EMAIL_MODE", "test");
  vi.stubEnv("BOOKING_CONFIRMATION_TEST_EMAIL", "collaudo@example.invalid");
  vi.stubEnv("BOOKING_CONFIRMATION_TEST_BOOKING_ID", "123");
  expect(await (await handler(request())).json()).toEqual({ success: true, emailStatus: "disabled" });
  expect(smtp.createTransport).not.toHaveBeenCalled();
});
