export const isResendTestRecipient = (recipient) =>
  typeof recipient === "string" && recipient === recipient.trim() &&
  /^(?:(?:delivered|bounced|complained)(?:\+[a-z0-9_-]+)?|suppressed)@resend\.dev$/i.test(recipient);
