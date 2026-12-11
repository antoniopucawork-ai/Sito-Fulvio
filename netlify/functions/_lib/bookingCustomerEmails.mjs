import { isResendTestRecipient } from "./resendTestRecipient.mjs";
import { getResendConfiguration, sendResendEmail } from "./resendEmail.mjs";

const APPOINTMENT_TYPES = {
  video: "Videochiamata",
  studio: "Appuntamento in studio",
  azienda: "Appuntamento in azienda",
};

function bookingDetails({ date, time, type, bookingId }) {
  const [year, month, day] = date.split("-");
  return [
    `Data ${day}/${month}/${year}`,
    `Ora ${time.slice(0, 5)} (ora italiana)`,
    APPOINTMENT_TYPES[type] ?? "Modalità da concordare con lo studio",
    "", `Richiesta n. ${bookingId}`,
  ].join("\n");
}

async function sendCustomerEmail({ recipient, subject, text, idempotencyKey }) {
  const mode = process.env.BOOKING_CUSTOMER_EMAIL_MODE;
  if (mode !== "test" && mode !== "live") return "disabled";

  const to = mode === "test" ? process.env.BOOKING_CUSTOMER_TEST_EMAIL : recipient;
  if (mode === "test" && !isResendTestRecipient(to)) return "failed";
  const result = await sendResendEmail(getResendConfiguration(mode), {
    to,
    subject: mode === "test" ? `[TEST] ${subject}` : subject,
    text,
    idempotencyKey,
  });
  return result.status === "accepted_by_provider" ? "accepted" : "failed";
}

export function sendBookingReceipt(booking, bookingId) {
  return sendCustomerEmail({
    recipient: booking.email,
    subject: "Richiesta di appuntamento ricevuta - Studio Martello",
    text: [
      "Lo Studio Martello ha ricevuto la sua richiesta. Le comunicheremo l'esito dopo aver verificato la disponibilità.",
      "", bookingDetails({ date: booking.date, time: booking.time, type: booking.appointmentType, bookingId }),
      "", "L'appuntamento è in attesa di conferma.",
    ].join("\n"),
    idempotencyKey: `booking-receipt/${bookingId}`,
  });
}

export function sendBookingConfirmation(booking, confirmProposal) {
  if (!booking?.appointment_date || !booking?.appointment_time) return "failed";
  return sendCustomerEmail({
    recipient: booking.email,
    subject: "Appuntamento confermato - Studio Martello",
    text: [
      confirmProposal
        ? "Lo Studio Martello ha confermato in via definitiva l'orario alternativo che ha accettato."
        : "Lo Studio Martello ha approvato la sua richiesta e confermato l'appuntamento.",
      "", bookingDetails({
        date: booking.appointment_date, time: booking.appointment_time,
        type: booking.appointment_type, bookingId: booking.id,
      }),
      "", "Per informazioni o modifiche risponda a questa email.",
    ].join("\n"),
    idempotencyKey: `booking-confirmation/${booking.id}`,
  });
}
