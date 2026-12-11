const EMAIL_ADDRESS = /^[^\s@,;<>()[\]"\\]+@[^\s@,;<>()[\]"\\]+\.[^\s@,;<>()[\]"\\]+$/;

export function getResendConfiguration(mode) {
  if (mode !== "test" && mode !== "live") return null;
  const from = process.env.BOOKING_SENDER_EMAIL?.trim();
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const replyTo = process.env.BOOKING_REPLY_TO_EMAIL?.trim();
  if (!from || !apiKey || (replyTo && !EMAIL_ADDRESS.test(replyTo)) ||
      (mode === "live" && (!replyTo || /@resend\.dev(?:>|$)/i.test(from)))) {
    return null;
  }
  return { from, apiKey, replyTo };
}

export async function sendResendEmail(configuration, { to, subject, text, idempotencyKey }) {
  if (!configuration || typeof to !== "string" || !EMAIL_ADDRESS.test(to) ||
      typeof idempotencyKey !== "string" || idempotencyKey.length === 0 || idempotencyKey.length > 256) {
    return { status: "configuration_error" };
  }

  const { from, apiKey, replyTo } = configuration;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      redirect: "error",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({ from, to: [to], subject, text, ...(replyTo && { reply_to: replyTo }) }),
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) {
      const result = await response.json().catch(() => null);
      return typeof result?.id === "string"
        ? { status: "accepted_by_provider", emailId: result.id }
        : { status: "uncertain" };
    }

    console.error("Invio email Resend non riuscito.", response.status);
    const rejected = response.status >= 400 && response.status < 500 &&
      ![408, 409, 429].includes(response.status);
    return { status: rejected ? "rejected_by_provider" : "uncertain" };
  } catch {
    console.error("Esito dell'invio Resend non verificabile.");
    return { status: "uncertain" };
  }
}
