import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const notification = vi.hoisted(() => vi.fn());
vi.mock("../../netlify/functions/_lib/bookingEmails.mjs", () => ({ sendNewBookingNotification: notification }));
import handler from "../../netlify/functions/create-booking.mjs";

let fetchMock;
const payload = (extra = {}) => ({
  firstName: "Cliente", lastName: "Test", email: "cliente@example.invalid", phone: "+3900000000",
  appointmentType: "video", date: "2030-01-08", time: "09:00", privacyAccepted: true,
  turnstileToken: "turnstile-test-placeholder", ...extra,
});
const request = (data = payload()) => new Request("https://app.example.invalid/create-booking", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2030-01-07T09:00:00Z"));
  vi.stubEnv("BOOKING_SUBMISSION_ENABLED", "true");
  vi.stubEnv("BOOKING_CUSTOMER_EMAIL_MODE", "disabled");
  vi.stubEnv("SUPABASE_URL", "https://supabase.example.invalid");
  vi.stubEnv("BOOKING_INTERNAL_SECRET", "internal-test-placeholder");
  notification.mockReset().mockResolvedValue(true);
  fetchMock = vi.fn().mockRejectedValue(new Error("HTTP non predisposto"));
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers(); });

describe("creazione: confine Netlify con Edge e email simulati", () => {
  test.each([null, [], {}, payload({ privacyAccepted: false }), payload({ date: "2030-01-06" })])(
    "rifiuta input invalido senza chiamate privilegiate (%j)", async (data) => {
      expect((await handler(request(data))).status).toBe(400);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(notification).not.toHaveBeenCalled();
    },
  );
  test.each([undefined, "false", "TRUE"])("blocca POST diretto con flag %s", async (flag) => {
    vi.stubEnv("BOOKING_SUBMISSION_ENABLED", flag);
    expect((await handler(request())).status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(notification).not.toHaveBeenCalled();
  });

  test("rifiuta GET senza chiamate esterne", async () => {
    expect((await handler(new Request("https://app.example.invalid/create-booking"))).status).toBe(405);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  test("rifiuta JSON malformato", async () => {
    expect((await handler(new Request("https://app.example.invalid/create-booking", { method: "POST", body: "{" }))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  test("rifiuta un corpo oltre il limite anche senza Content-Length", async () => {
    expect((await handler(request(payload({ notes: "x".repeat(11_000) })))).status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  test("il cliente non può inoltrare status, durata o approvazione alla RPC", async () => {
    fetchMock.mockResolvedValue(Response.json({ success: true, bookingId: 7 }));
    const response = await handler(request(payload({ status: "confirmed", duration: 1, approved_by: "attacker-test" })));
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body).toMatchObject({ status: "pending", bookingId: 7 });
    expect(JSON.stringify(body)).not.toContain("internal-test-placeholder");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("https://supabase.example.invalid/functions/v1/create-booking");
    expect(options.headers["x-booking-secret"]).toBe("internal-test-placeholder");
    const forwarded = JSON.parse(options.body);
    expect(forwarded).not.toHaveProperty("status");
    expect(forwarded).not.toHaveProperty("duration");
    expect(forwarded).not.toHaveProperty("approved_by");
    expect(forwarded.turnstileToken).toBe("turnstile-test-placeholder");
  });
  test("Turnstile rifiutato dalla Edge: nessuna notifica", async () => {
    fetchMock.mockResolvedValue(Response.json({ success: false, message: "Verifica non riuscita" }, { status: 403 }));
    expect((await handler(request())).status).toBe(400);
    expect(notification).not.toHaveBeenCalled();
  });
  test("errore di rete: risposta generica senza dettagli interni", async () => {
    const response = await handler(request());
    expect(response.status).toBe(502);
    expect(JSON.stringify(await response.json())).not.toContain("HTTP non predisposto");
    expect(notification).not.toHaveBeenCalled();
  });
  test("notifica fallita dopo salvataggio: richiesta ancora ricevuta come pending", async () => {
    fetchMock.mockResolvedValue(Response.json({ success: true, bookingId: 7 }));
    notification.mockResolvedValue(false);
    const response = await handler(request());
    expect(response.status).toBe(201);
    expect((await response.json()).status).toBe("pending");
    expect(notification).toHaveBeenCalledTimes(1);
  });
  test("dopo il salvataggio invia la ricevuta al cliente e avvisa lo studio", async () => {
    vi.stubEnv("BOOKING_CUSTOMER_EMAIL_MODE", "live");
    vi.stubEnv("BOOKING_SENDER_EMAIL", "prenotazioni@notifiche.example.invalid");
    vi.stubEnv("BOOKING_REPLY_TO_EMAIL", "studio@example.invalid");
    vi.stubEnv("RESEND_API_KEY", "synthetic-resend-key");
    fetchMock.mockResolvedValueOnce(Response.json({ success: true, bookingId: 7 }))
      .mockResolvedValueOnce(Response.json({ id: "receipt-test" }));
    expect((await handler(request())).status).toBe(201);
    expect(notification).toHaveBeenCalledWith(expect.objectContaining({ email: "cliente@example.invalid" }), 7);
    const [url, options] = fetchMock.mock.calls[1];
    expect(url).toBe("https://api.resend.com/emails");
    expect(JSON.parse(options.body)).toMatchObject({
      to: ["cliente@example.invalid"], reply_to: "studio@example.invalid",
      subject: "Richiesta di appuntamento ricevuta - Studio Martello",
    });
    expect(options.headers["Idempotency-Key"]).toBe("booking-receipt/7");
  });

  test("un errore Resend sulla ricevuta non annulla la richiesta registrata", async () => {
    vi.stubEnv("BOOKING_CUSTOMER_EMAIL_MODE", "live");
    vi.stubEnv("BOOKING_SENDER_EMAIL", "prenotazioni@notifiche.example.invalid");
    vi.stubEnv("BOOKING_REPLY_TO_EMAIL", "studio@example.invalid");
    vi.stubEnv("RESEND_API_KEY", "synthetic-resend-key");
    fetchMock.mockResolvedValueOnce(Response.json({ success: true, bookingId: 7 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    const response = await handler(request());
    expect(response.status).toBe(201);
    expect((await response.json()).status).toBe("pending");
    expect(notification).toHaveBeenCalledOnce();
  });

});
