// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import BookingProposalResponsePage from "./BookingProposalResponsePage.jsx";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

test.each([
  ["Accetta la proposta", "accepted", "Proposta accettata. Attendi la conferma dello studio."],
  ["Rifiuta la proposta", "declined", "Rifiuto registrato."],
])("registra %s soltanto dopo il comando esplicito", async (label, response, message) => {
  const token = "a".repeat(64);
  window.history.replaceState(null, "", "/prenotazioni/proposta#token=" + token);
  const fetch = vi.fn().mockResolvedValue(Response.json({ success: true }));
  vi.stubGlobal("fetch", fetch);

  render(<BookingProposalResponsePage />);
  expect(window.location.hash).toBe("");
  expect(fetch).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: label }));
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ token, response });
  expect(fetch.mock.calls[0][0]).toBe("/.netlify/functions/respond-booking-proposal");
  expect(screen.getByRole("status")).toHaveTextContent(message);
});
