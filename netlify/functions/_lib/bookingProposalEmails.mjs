import { isResendTestRecipient } from "./resendTestRecipient.mjs";

const RESEND_API_URL = "https://api.resend.com/emails";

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

  const apiKey = process.env.RESEND_API_KEY;
  const sender = process.env.BOOKING_SENDER_EMAIL;

  const testRecipient = process.env.BOOKING_PROPOSAL_TEST_EMAIL;

  const destination = mode === "test" ? testRecipient : recipient;

  if (
    !apiKey ||
    !sender ||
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

  // Il dominio di prova Resend non deve
  // essere utilizzato per invii reali.
  if (mode === "live" && /@resend\.dev(?:>|$)/i.test(sender.trim())) {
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

  try {
    const response = await fetch(RESEND_API_URL, {
      method: "POST",
      redirect: "error",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        from: sender,
        to: [destination],
        subject,
        text: message,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (response.ok) {
      const result = await response.json().catch(() => null);

      if (typeof result?.id === "string") {
        return {
          status: "accepted_by_provider",
          emailId: result.id,
        };
      }

      return { status: "uncertain" };
    }

    console.error("Resend ha restituito HTTP:", response.status);

    // Un rifiuto definitivo è diverso
    // da un timeout o errore temporaneo.
    if (
      response.status >= 400 &&
      response.status < 500 &&
      ![408, 409, 429].includes(response.status)
    ) {
      return { status: "rejected_by_provider" };
    }

    return { status: "uncertain" };
  } catch (error) {
    console.error(
      "Esito invio email non verificabile:",
      error instanceof Error ? error.name : "Errore sconosciuto",
    );

    return { status: "uncertain" };
  }
};
