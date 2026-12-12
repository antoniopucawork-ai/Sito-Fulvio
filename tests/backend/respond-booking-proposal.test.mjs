import { createHash } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import handler from "../../netlify/functions/respond-booking-proposal.mjs";

const token = "a".repeat(64); // Token di prova, nessuna credenziale reale.
let fetchMock;
const request = (response = "accepted", value = token) => new Request("https://app.example.invalid/respond-booking-proposal", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: value, response }),
});
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://supabase.example.invalid");
  vi.stubEnv("BOOKING_NOTIFICATION_EMAIL_MODE", "disabled");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-test-placeholder");
  fetchMock = vi.fn().mockRejectedValue(new Error("HTTP non predisposto"));
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

test("GET non registra risposte", async () => {
  expect((await handler(new Request("https://app.example.invalid/respond-booking-proposal"))).status).toBe(405);
  expect(fetchMock).not.toHaveBeenCalled();
});
test.each(["", "token-invalido", "a".repeat(63)])("token malformato rifiutato senza RPC (%s)", async (value) => {
  expect((await handler(request("accepted", value))).status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
});
test("il cliente non può chiedere confirmed", async () => {
  expect((await handler(request("confirmed"))).status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
});
test.each(["accepted", "declined"])("%s inoltra solo hash e decisione, senza comando di conferma", async (decision) => {
  fetchMock.mockResolvedValue(Response.json({ success: true }));
  const response = await handler(request(decision));
  expect(response.status).toBe(200);
  const [url, options] = fetchMock.mock.calls[0];
  expect(String(url)).toBe("https://supabase.example.invalid/rest/v1/rpc/respond_to_booking_proposal");
  expect(JSON.parse(options.body)).toEqual({ p_token_hash: createHash("sha256").update(token).digest("hex"), p_response: decision });
  expect(options.body).not.toContain(token);
  const result = await response.json();
  expect(result.proposalStatus).toBe(decision);
  expect(result).not.toHaveProperty("status", "confirmed");
  expect(JSON.stringify(result)).not.toContain(token);
});
test("RPC rifiuta token scaduto/usato: risposta 410", async () => {
  fetchMock.mockResolvedValue(Response.json({ success: false }));
  expect((await handler(request())).status).toBe(410);
});

const savedProposal = {
  booking_id: 17,
  proposed_date: "2030-01-09",
  proposed_time: "11:30:00",
  bookings: { first_name: "Cliente", last_name: "Sintetico" },
};

function enableNotifications() {
  vi.stubEnv("BOOKING_NOTIFICATION_EMAIL_MODE", "live");
  vi.stubEnv("RESEND_API_KEY", "synthetic-resend-placeholder");
  vi.stubEnv("BOOKING_SENDER_EMAIL", "prenotazioni@notifiche.example.invalid");
  vi.stubEnv("BOOKING_REPLY_TO_EMAIL", "studio@example.invalid");
  vi.stubEnv("BOOKING_NOTIFICATION_EMAIL", "studio@example.invalid");
}

test.each(["accepted", "declined"])("%s notifica lo studio solo dopo la risposta registrata", async (decision) => {
  enableNotifications();
  fetchMock.mockResolvedValueOnce(Response.json({ success: true, proposal_status: decision }))
    .mockResolvedValueOnce(Response.json([savedProposal]))
    .mockResolvedValueOnce(Response.json({ id: "synthetic-email" }));

  const response = await handler(request(decision));
  expect(response.status).toBe(200);
  expect((await response.json()).proposalStatus).toBe(decision);
  expect(fetchMock).toHaveBeenCalledTimes(3);
  const [lookupUrl, lookupOptions] = fetchMock.mock.calls[1];
  expect(lookupUrl.pathname).toBe("/rest/v1/booking_proposal_tokens");
  expect(lookupUrl.searchParams.get("used_at")).toBe("not.is.null");
  expect(lookupUrl.searchParams.get("token_hash")).toBe(
    "eq." + createHash("sha256").update(token).digest("hex"),
  );
  expect(lookupOptions.headers.apikey).toBe("service-test-placeholder");
  const [emailUrl, emailOptions] = fetchMock.mock.calls[2];
  expect(emailUrl).toBe("https://api.resend.com/emails");
  const email = JSON.parse(emailOptions.body);
  expect(email).toMatchObject({
    to: ["studio@example.invalid"],
    from: "prenotazioni@notifiche.example.invalid",
    reply_to: "studio@example.invalid",
  });
  for (const required of ["Cliente Sintetico", "17", "09/01/2030", "11:30", "https://www.studiomartello.eu/admin"]) {
    expect(email.text).toContain(required);
  }
  expect(email.text).toContain(decision === "accepted" ? "confermare definitivamente" : "nuova disponibilità");
  expect(email.subject).toContain(decision === "accepted" ? "accettata" : "rifiutata");
  expect(emailOptions.headers["Idempotency-Key"]).toBe(
    "booking-proposal-response/" + createHash("sha256").update(token).digest("hex"),
  );
  expect(JSON.stringify(fetchMock.mock.calls)).not.toContain(token);

});

test("token già usato: nessuna lettura dei dati e nessuna notifica duplicata", async () => {
  enableNotifications();
  fetchMock.mockResolvedValueOnce(Response.json({ success: true }))
    .mockResolvedValueOnce(Response.json([savedProposal]))
    .mockResolvedValueOnce(Response.json({ id: "synthetic-email" }))
    .mockResolvedValueOnce(Response.json({ success: false }));
  expect((await handler(request())).status).toBe(200);
  expect((await handler(request())).status).toBe(410);
  expect(fetchMock.mock.calls.filter(([url]) => String(url) === "https://api.resend.com/emails")).toHaveLength(1);
});

test.each([422, 429, 503])("errore Resend %s: conserva la risposta del cliente e non riprova", async (status) => {
  enableNotifications();
  fetchMock.mockResolvedValueOnce(Response.json({ success: true }))
    .mockResolvedValueOnce(Response.json([savedProposal]))
    .mockResolvedValueOnce(new Response(null, { status }));
  const response = await handler(request("declined"));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ success: true, proposalStatus: "declined" });
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(console.error).toHaveBeenCalled();
});

test("timeout Resend: la risposta salvata rimane un successo per il cliente", async () => {
  enableNotifications();
  fetchMock.mockResolvedValueOnce(Response.json({ success: true }))
    .mockResolvedValueOnce(Response.json([savedProposal]))
    .mockRejectedValueOnce(new Error("Timeout sintetico"));
  expect((await handler(request())).status).toBe(200);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

test("errore nella lettura successiva al salvataggio: nessuna email e risposta conservata", async () => {
  enableNotifications();
  fetchMock.mockResolvedValueOnce(Response.json({ success: true }))
    .mockRejectedValueOnce(new Error("Lettura fallita"));
  expect((await handler(request())).status).toBe(200);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test("RPC fallita: nessuna notifica", async () => {
  enableNotifications();
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
  expect((await handler(request())).status).toBe(502);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test("modalità test: non invia alla casella reale", async () => {
  enableNotifications();
  vi.stubEnv("BOOKING_NOTIFICATION_EMAIL_MODE", "test");
  fetchMock.mockResolvedValueOnce(Response.json({ success: true }));
  expect((await handler(request())).status).toBe(200);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
