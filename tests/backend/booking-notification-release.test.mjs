import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { sendNewBookingNotification } from "../../netlify/functions/_lib/bookingEmails.mjs";

const booking = { firstName: "Fixture", lastName: "Test", email: "user@example.invalid",
  phone: "+3900000000", appointmentType: "video", date: "2030-01-08", time: "09:00" };

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", "synthetic-not-a-key");
  vi.stubEnv("BOOKING_SENDER_EMAIL", "sender@example.invalid");
  vi.stubEnv("BOOKING_NOTIFICATION_EMAIL", "real-inbox@example.invalid");
  vi.stubGlobal("fetch", vi.fn());
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test.each([undefined, "disabled", "test"])("does not deliver to a real-format address with mode %s", async (mode) => {
  vi.stubEnv("BOOKING_NOTIFICATION_EMAIL_MODE", mode);
  expect(await sendNewBookingNotification(booking, 12)).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
});

test("test mode uses the exact Resend simulator address", async () => {
  vi.stubEnv("BOOKING_NOTIFICATION_EMAIL_MODE", "test");
  vi.stubEnv("BOOKING_NOTIFICATION_EMAIL", "delivered+fixture@resend.dev");
  fetch.mockResolvedValue(Response.json({ id: "synthetic" }));
  expect(await sendNewBookingNotification(booking, 12)).toBe(true);
  expect(JSON.parse(fetch.mock.calls[0][1].body).to).toEqual(["delivered+fixture@resend.dev"]);
});
