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
