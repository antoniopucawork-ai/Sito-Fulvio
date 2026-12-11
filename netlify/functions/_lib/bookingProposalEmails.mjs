import { isResendTestRecipient } from "./resendTestRecipient.mjs";

import { getResendConfiguration, sendResendEmail } from "./resendEmail.mjs";

const isValidProposalUrl = (value, mode) => {
  try {
    const url = new URL(value);

    const isHttps = url.protocol === "https:";
    const isLocalTest =
      mode === "test" &&
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(url.hostname);

    return (
      (isHttps || isLocalTest) &&
      !url.username &&
      !url.password &&
      !url.search &&
      /^#token=[a-f0-9]{64}$/.test(url.hash)
    );
  } catch {
    return false;
  }
};

export const sendBookingProposalEmail = async ({
  recipient,
  firstName,
  proposedDate,
  proposedTime,
  proposalNote,
  expiresAt,
  proposalUrl,
  idempotencyKey,
}) => {
  const mode = process.env.BOOKING_PROPOSAL_EMAIL_MODE ?? "disabled";

  // Nessun invio finché la funzione
  // non viene abilitata esplicitamente.
  if (mode !== "test" && mode !== "live") {
    return { status: "disabled" };
  }

  const configuration = getResendConfiguration(mode);

  const testRecipient = process.env.BOOKING_PROPOSAL_TEST_EMAIL;

  const destination = mode === "test" ? testRecipient : recipient;

  if (
    !configuration ||
    !destination ||
    (mode === "test" && !isResendTestRecipient(destination)) ||
    typeof idempotencyKey !== "string" ||
    idempotencyKey.length === 0 ||
    idempotencyKey.length > 256 ||
    !isValidProposalUrl(proposalUrl, mode)
  ) {
    console.error("Configurazione email proposta non valida.");

    return { status: "configuration_error" };
  }

  const date = String(proposedDate ?? "");
  const time = String(proposedTime ?? "").slice(0, 5);

  const name = typeof firstName === "string" ? firstName.trim() : "";

  const note = typeof proposalNote === "string" ? proposalNote.trim() : "";

  const expiry = new Date(expiresAt);

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !/^\d{2}:\d{2}$/.test(time) ||
    Number.isNaN(expiry.getTime())
  ) {
    return { status: "configuration_error" };
  }

  const subject =
    mode === "test"
      ? "[TEST] Proposta di appuntamento - Studio Martello"
      : "Proposta di appuntamento - Studio Martello";

  const message = [
    mode === "test" ? "EMAIL DI PROVA" : "",
    "",
    `Gentile ${name || "cliente"},`,
    "",
    "Lo Studio Martello propone un nuovo orario per il suo appuntamento.",
    "",
    `Data proposta: ${date}`,
    `Ora proposta: ${time}`,
    "",
    note ? `Messaggio dello studio: ${note}` : "",
    "",
    "Per accettare o rifiutare la proposta, apra questo collegamento:",
    proposalUrl,
    "",
    `Il collegamento scade il ${expiry.toLocaleString("it-IT", {
      timeZone: "Europe/Rome",
      dateStyle: "long",
      timeStyle: "short",
    })}.`,
    "",
    "IMPORTANTE: accettare la proposta non conferma automaticamente l'appuntamento.",
    "La conferma definitiva verrà comunicata dallo studio.",
    "",
    "Se non ha richiesto questo appuntamento, può ignorare il messaggio.",
    "",
    "Studio Martello",
  ]
    .filter(
      (line, index, lines) =>
        line !== "" || index === 0 || lines[index - 1] !== "",
    )
    .join("\n")
    .trim();

  return sendResendEmail(configuration, {
    to: destination, subject, text: message, idempotencyKey,
  });
};
