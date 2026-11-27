import { createHash, randomBytes } from "node:crypto";
import { sendBookingProposalEmail } from "./bookingProposalEmails.mjs";
import { isResendTestRecipient } from "./resendTestRecipient.mjs";

const reply = (status, message) => ({ status, body: { success: status === 200, message } });

const configuredOrigin = () => {
  const mode = process.env.BOOKING_PROPOSAL_EMAIL_MODE;
  if (!["test", "live"].includes(mode) || !process.env.RESEND_API_KEY ||
      !process.env.BOOKING_SENDER_EMAIL ||
      (mode === "test" && !isResendTestRecipient(process.env.BOOKING_PROPOSAL_TEST_EMAIL))) return null;
  try {
    const url = new URL(process.env.BOOKING_PROPOSAL_PUBLIC_ORIGIN);
    const local = mode === "test" && url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname);
    return (url.protocol === "https:" || local) && url.pathname === "/" &&
      !url.username && !url.password && !url.search && !url.hash ? url.origin : null;
  } catch {
    return null;
  }
};

export async function sendBookingProposal(bookingId, rpc) {
  const origin = configuredOrigin();
  if (!origin) return reply(503, "Invio delle proposte non configurato.");

  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const prepared = await rpc("prepare_booking_proposal_send", {
    p_booking_id: bookingId, p_token_hash: tokenHash,
  });
  if (!prepared?.success) return reply(409, "La bozza non è più disponibile per l’invio.");

  const delivery = await sendBookingProposalEmail({
    recipient: prepared.email,
    firstName: prepared.firstName,
    proposedDate: prepared.proposedDate,
    proposedTime: prepared.proposedTime,
    proposalNote: prepared.proposalNote,
    expiresAt: prepared.expiresAt,
    proposalUrl: `${origin}/prenotazioni/proposta#token=${token}`,
    idempotencyKey: `booking-proposal-${tokenHash}`,
  });
  const outcome = ["disabled", "configuration_error"].includes(delivery.status)
    ? "rejected_by_provider" : delivery.status;
  const completed = await rpc("complete_booking_proposal_send", {
    p_booking_id: bookingId, p_token_hash: tokenHash, p_outcome: outcome,
  }).catch(() => null);
  if (!completed?.success || outcome === "uncertain") {
    return reply(502, "Esito dell’invio incerto. Aggiorna l’elenco e verifica l’esito prima di riprovare.");
  }
  if (outcome === "rejected_by_provider") {
    return reply(502, "La proposta non è stata inviata. La bozza rimane disponibile.");
  }
  return reply(200, "Email della proposta accettata dal servizio di invio.");
}
