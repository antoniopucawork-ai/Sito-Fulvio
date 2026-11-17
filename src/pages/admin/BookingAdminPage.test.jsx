// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import "@testing-library/jest-dom/vitest";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(), signIn: vi.fn(), signOut: vi.fn(), onAuthStateChange: vi.fn(),
  from: vi.fn(), adminLookup: vi.fn(), loadBookings: vi.fn(), updateBooking: vi.fn(),
  unsubscribe: vi.fn(), listener: null,
}));

vi.mock("../../lib/supabase.js", () => ({
  supabase: {
    auth: {
      getUser: mocks.getUser, signInWithPassword: mocks.signIn,
      signOut: mocks.signOut, onAuthStateChange: mocks.onAuthStateChange,
    },
    from: mocks.from,
  },
}));

vi.mock("../../components/Admin/AdminDashboard.jsx", () => ({
  default: ({ bookings, onLogout, onRefresh, onUpdateBooking }) => (
    <div data-testid="dashboard">
      <button onClick={onLogout}>Esci</button>
      <button onClick={onRefresh}>Aggiorna</button>
      <button onClick={() => onUpdateBooking(7, "confirmed")}>Approva test</button>
      {bookings.map((booking) => <p key={booking.id}>{booking.email}</p>)}
    </div>
  ),
}));

import BookingAdminPage from "./BookingAdminPage.jsx";

const admin = { id: "admin-test" };
const identity = (user = admin) => ({ data: { user }, error: null });
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};
const openAdmin = () => render(
  <MemoryRouter initialEntries={["/admin"]}>
    <Routes>
      <Route path="/admin" element={<BookingAdminPage />} />
      <Route path="/" element={<h1>Pagina pubblica</h1>} />
    </Routes>
  </MemoryRouter>,
);
const authEvent = async (event, user = null) => {
  await act(async () => {
    mocks.listener(event, user ? { user } : null);
  });
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getUser.mockResolvedValue(identity());
  mocks.adminLookup.mockResolvedValue({ data: { user_id: admin.id }, error: null });
  mocks.loadBookings.mockResolvedValue({ data: [], error: null });
  mocks.updateBooking.mockResolvedValue({ data: { id: 7, status: "confirmed" }, error: null });
  mocks.signOut.mockImplementation(async () => {
    mocks.listener("SIGNED_OUT", null);
    return { error: null };
  });
  mocks.onAuthStateChange.mockImplementation((listener) => {
    mocks.listener = listener;
    return { data: { subscription: { unsubscribe: mocks.unsubscribe } } };
  });
  mocks.from.mockImplementation((table) => {
    if (table === "admin_users") {
      return { select: () => ({ eq: () => ({ maybeSingle: mocks.adminLookup }) }) };
    }
    if (table === "bookings") {
      return {
        select: () => ({ order: mocks.loadBookings }),
        update: () => ({ eq: () => ({ eq: () => ({ select: () => ({ maybeSingle: mocks.updateBooking }) }) }) }),
      };
    }
    throw new Error("Tabella non predisposta nel test");
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("accesso amministrativo con Supabase simulato", () => {
  test("anonimo: login visibile e nessuna lettura delle prenotazioni", async () => {
    mocks.getUser.mockResolvedValue(identity(null));
    openAdmin();
    expect(await screen.findByLabelText("Password")).toBeInTheDocument();
    expect(screen.queryByTestId("dashboard")).not.toBeInTheDocument();
    expect(mocks.from).not.toHaveBeenCalledWith("bookings");
  });

  test("non admin: accesso negato senza leggere bookings o scrivere admin_users", async () => {
    mocks.adminLookup.mockResolvedValue({ data: null, error: null });
    openAdmin();
    expect(await screen.findByText("Non hai i permessi per accedere a quest'area.")).toBeInTheDocument();
    expect(mocks.from).not.toHaveBeenCalledWith("bookings");
    expect(screen.queryByTestId("dashboard")).not.toBeInTheDocument();
  });

  test("i dati non vengono caricati prima della verifica del ruolo", async () => {
    const lookup = deferred();
    mocks.adminLookup.mockReturnValueOnce(lookup.promise);
    openAdmin();
    await waitFor(() => expect(mocks.adminLookup).toHaveBeenCalled());
    expect(screen.getByText("Verifica dell'accesso in corso...")).toBeInTheDocument();
    expect(mocks.from).not.toHaveBeenCalledWith("bookings");
    await act(async () => lookup.resolve({ data: { user_id: admin.id }, error: null }));
    expect(await screen.findByTestId("dashboard")).toBeInTheDocument();
    await waitFor(() => expect(mocks.loadBookings).toHaveBeenCalledTimes(1));
  });

  test("una verifica completata dopo SIGNED_OUT non riapre la dashboard", async () => {
    const lookup = deferred();
    mocks.adminLookup.mockReturnValueOnce(lookup.promise);
    openAdmin();
    await waitFor(() => expect(mocks.adminLookup).toHaveBeenCalled());
    await authEvent("SIGNED_OUT");
    await act(async () => lookup.resolve({ data: { user_id: admin.id }, error: null }));
    expect(screen.queryByTestId("dashboard")).not.toBeInTheDocument();
    expect(mocks.from).not.toHaveBeenCalledWith("bookings");
  });

  test("cambio identità: il ruolo viene verificato di nuovo prima di mostrare dati", async () => {
    openAdmin();
    await screen.findByTestId("dashboard");
    await waitFor(() => expect(mocks.loadBookings).toHaveBeenCalledTimes(1));
    mocks.getUser.mockResolvedValue(identity({ id: "utente-non-admin" }));
    mocks.adminLookup.mockResolvedValue({ data: null, error: null });
    await authEvent("SIGNED_IN", { id: "utente-non-admin" });
    await waitFor(() => expect(screen.queryByTestId("dashboard")).not.toBeInTheDocument());
    expect(await screen.findByText("Non hai i permessi per accedere a quest'area.")).toBeInTheDocument();
    expect(mocks.loadBookings).toHaveBeenCalledTimes(1);
  });

  test("logout nasconde immediatamente i dati anche se signOut è ancora in corso", async () => {
    const logout = deferred();
    mocks.signOut.mockReturnValueOnce(logout.promise);
    openAdmin();
    await screen.findByTestId("dashboard");
    fireEvent.click(screen.getByText("Esci"));
    expect(screen.queryByTestId("dashboard")).not.toBeInTheDocument();
    await act(async () => logout.resolve({ error: null }));
  });

  test("revoca del ruolo prima di un comando: nessun UPDATE e dashboard chiusa", async () => {
    openAdmin();
    await screen.findByTestId("dashboard");
    await waitFor(() => expect(mocks.loadBookings).toHaveBeenCalledTimes(1));
    mocks.adminLookup.mockResolvedValue({ data: null, error: null });
    fireEvent.click(screen.getByText("Approva test"));
    await waitFor(() => expect(screen.queryByTestId("dashboard")).not.toBeInTheDocument());
    expect(mocks.updateBooking).not.toHaveBeenCalled();
  });

  test("sessione rifiutata da Auth durante refresh: nessuna nuova lettura e dati nascosti", async () => {
    openAdmin();
    await screen.findByTestId("dashboard");
    await waitFor(() => expect(mocks.loadBookings).toHaveBeenCalledTimes(1));
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: new Error("Sessione rifiutata") });
    fireEvent.click(screen.getByText("Aggiorna"));
    await waitFor(() => expect(screen.queryByTestId("dashboard")).not.toBeInTheDocument());
    expect(mocks.loadBookings).toHaveBeenCalledTimes(1);
  });

  test("login riuscito: autorizzazione attraverso evento Auth e verifica del ruolo", async () => {
    mocks.getUser.mockResolvedValue(identity(null));
    openAdmin();
    await screen.findByLabelText("Password");
    mocks.getUser.mockResolvedValue(identity());
    mocks.signIn.mockImplementation(async () => {
      mocks.listener("SIGNED_IN", { user: admin });
      return { data: { user: admin }, error: null };
    });
    fireEvent.change(screen.getByLabelText("Indirizzo email"), { target: { value: "admin@example.invalid" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "test-password-placeholder" } });
    fireEvent.click(screen.getByText("Accedi"));
    expect(await screen.findByTestId("dashboard")).toBeInTheDocument();
    expect(mocks.adminLookup).toHaveBeenCalled();
  });

  test("una lettura tardiva della sessione precedente non ripristina dati riservati", async () => {
    const oldBookings = deferred();
    mocks.loadBookings.mockReturnValueOnce(oldBookings.promise);
    openAdmin();
    await screen.findByTestId("dashboard");
    await waitFor(() => expect(mocks.loadBookings).toHaveBeenCalledTimes(1));
    await authEvent("SIGNED_OUT");
    mocks.loadBookings.mockResolvedValue({ data: [{ id: 8, email: "corrente@example.invalid" }], error: null });
    await authEvent("SIGNED_IN", admin);
    expect(await screen.findByText("corrente@example.invalid")).toBeInTheDocument();
    await act(async () => oldBookings.resolve({ data: [{ id: 7, email: "precedente@example.invalid" }], error: null }));
    expect(screen.queryByText("precedente@example.invalid")).not.toBeInTheDocument();
    expect(screen.getByText("corrente@example.invalid")).toBeInTheDocument();
  });

  test("errore nella verifica del ruolo: nessuna lettura riservata", async () => {
    mocks.adminLookup.mockResolvedValue({ data: null, error: { message: "Errore simulato" } });
    openAdmin();
    expect(await screen.findByText("Impossibile verificare la sessione.")).toBeInTheDocument();
    expect(mocks.from).not.toHaveBeenCalledWith("bookings");
  });

  test("unsubscribe alla chiusura della pagina", () => {
    const view = openAdmin();
    view.unmount();
    expect(mocks.unsubscribe).toHaveBeenCalledTimes(1);
  });
});
