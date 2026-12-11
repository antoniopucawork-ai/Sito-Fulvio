import { isResendTestRecipient } from "./resendTestRecipient.mjs";

import { getResendConfiguration, sendResendEmail } from "./resendEmail.mjs";

export const sendNewBookingNotification = async (booking, bookingId) => {
  const mode = process.env.BOOKING_NOTIFICATION_EMAIL_MODE;
  if (mode !== "test" && mode !== "live") return false;

  const recipient = process.env.BOOKING_NOTIFICATION_EMAIL;
  if (mode === "test" && !isResendTestRecipient(recipient)) return false;

  const appointmentTypes = {
    video: "Videochiamata",
    studio: "Appuntamento in studio",
    azienda: "Appuntamento in azienda",
  };

  const appointmentType =
    appointmentTypes[booking.appointmentType] || booking.appointmentType;

  const emailText = `
Nuova richiesta di appuntamento

Cliente: ${booking.firstName} ${booking.lastName}
Email: ${booking.email}
Telefono: ${booking.phone}

Modalità: ${appointmentType}
Data: ${booking.date}
Ora: ${booking.time}

ID prenotazione: ${bookingId}

La richiesta è in attesa di approvazione.

Accedi al gestionale per visualizzarla.
`.trim();

  const delivery = await sendResendEmail(getResendConfiguration(mode), {
    to: recipient,
    subject: `Nuova richiesta di appuntamento - ${booking.firstName} ${booking.lastName}`,
    text: emailText,
    idempotencyKey: `booking-studio-notification/${bookingId}`,
  });
  return delivery.status === "accepted_by_provider";
};
