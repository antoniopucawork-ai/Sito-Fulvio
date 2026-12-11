import { createHash } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { sendBookingProposal } from "../../netlify/functions/_lib/sendBookingProposal.mjs";

const prepared = {
  success: true, email: "recipient@example.invalid", firstName: "Fixture",
  proposedDate: "2030-01-08", proposedTime: "09:00", expiresAt: "2030-01-07T12:00:00Z",
};
const prepareRpc = () => vi.fn().mockResolvedValueOnce(prepared).mockResolvedValueOnce({ success: true });

beforeEach(() => {
  vi.stubEnv("BOOKING_PROPOSAL_EMAIL_MODE", "test");
  vi.stubEnv("BOOKING_PROPOSAL_PUBLIC_ORIGIN", "http://127.0.0.1:5555");
  vi.stubEnv("BOOKING_PROPOSAL_TEST_EMAIL", "delivered+fixture@resend.dev");
  vi.stubEnv("BOOKING_SENDER_EMAIL", "sender@example.invalid");
  vi.stubEnv("BOOKING_REPLY_TO_EMAIL", "studio@example.invalid");
  vi.stubEnv("RESEND_API_KEY", "synthetic-not-a-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("sends a fragment-only token and uses only its hash in both RPC calls", async () => {
  const rpc = prepareRpc();
  const mockFetch = vi.fn().mockResolvedValue(Response.json({ id: "fixture-message" }));
  vi.stubGlobal("fetch", mockFetch);
  const result = await sendBookingProposal(12, rpc);
  expect(result.status).toBe(200);
  const message = JSON.parse(mockFetch.mock.calls[0][1].body);
  expect(message.to).toEqual(["delivered+fixture@resend.dev"]);
  expect(message.reply_to).toBe("studio@example.invalid");
  const token = message.text.match(/\/prenotazioni\/proposta#token=([a-f0-9]{64})/)?.[1];
  expect(token).toBeDefined();
  const hash = createHash("sha256").update(token).digest("hex");
  expect(rpc).toHaveBeenNthCalledWith(1, "prepare_booking_proposal_send", { p_booking_id: 12, p_token_hash: hash });
  expect(rpc).toHaveBeenNthCalledWith(2, "complete_booking_proposal_send", {
    p_booking_id: 12, p_token_hash: hash, p_outcome: "accepted_by_provider",
  });
  expect(JSON.stringify(result)).not.toContain(token);
});

test.each([[422, "rejected_by_provider"], [503, "uncertain"]])(
  "classifies a simulated provider response %i as %s",
  async (status, outcome) => {
    const rpc = prepareRpc();
    const mockFetch = vi.fn().mockResolvedValue(new Response(null, { status }));
    vi.stubGlobal("fetch", mockFetch);
    expect((await sendBookingProposal(12, rpc)).status).toBe(502);
    expect(rpc.mock.calls[1][1].p_outcome).toBe(outcome);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  },
);

test("does not prepare a proposal when delivery is disabled", async () => {
  vi.stubEnv("BOOKING_PROPOSAL_EMAIL_MODE", "disabled");
  const rpc = vi.fn();
  expect((await sendBookingProposal(12, rpc)).status).toBe(503);
  expect(rpc).not.toHaveBeenCalled();
});

test("does not prepare a test proposal addressed to a recipient outside the simulator", async () => {
  vi.stubEnv("BOOKING_PROPOSAL_TEST_EMAIL", "real-inbox@example.invalid");
  const rpc = vi.fn();
  expect((await sendBookingProposal(12, rpc)).status).toBe(503);
  expect(rpc).not.toHaveBeenCalled();
});
