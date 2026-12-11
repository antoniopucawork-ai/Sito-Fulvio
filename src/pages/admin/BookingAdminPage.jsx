import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase.js";
import AdminDashboard from "../../components/Admin/AdminDashboard.jsx";
import "./BookingAdminPage.css";

// ==========================================
// CONFIGURAZIONE
// ==========================================

const ALLOWED_STATUSES = ["confirmed", "rejected"];

const BOOKING_FIELDS = `
  id,
  created_at,
  first_name,
  last_name,
  email,
  phone,
  appointment_type,
  appointment_date,
  appointment_time,
  duration_minutes,
  status,
  company_name,
  company_address,
  notes,
  approved_by,
  approved_at,
  updated_at,
  google_event_id,
  proposed_date,
  proposed_time,
  proposal_note,
  proposal_sent_at,
  proposal_status
`;

async function postAdminFunction(name, userId, payload, current) {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (!current()) return null;
  if (error || !session?.access_token || session.user?.id !== userId) {
    throw new Error("Sessione scaduta. Effettua nuovamente l'accesso.");
  }

  const response = await fetch(`/.netlify/functions/${name}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(payload),
  });
  return { response, result: await response.json().catch(() => null) };
}

// ==========================================
// COMPONENTE PRINCIPALE
// ==========================================

const BookingAdminPage = () => {
  // ==========================================
  // STATO LOGIN
  // ==========================================

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);

  const [message, setMessage] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);

  // ==========================================
  // STATO PRENOTAZIONI
  // ==========================================

  const [bookings, setBookings] = useState([]);

  const [bookingsLoading, setBookingsLoading] = useState(false);

  const [bookingsError, setBookingsError] = useState("");

  // ==========================================
  // STATO AGGIORNAMENTO PRENOTAZIONI
  // ==========================================

  const [updatingBookingId, setUpdatingBookingId] = useState(null);

  const [bookingActionError, setBookingActionError] = useState("");

  const [bookingActionSuccess, setBookingActionSuccess] = useState("");

  // Impedisce richieste contemporanee anche prima
  // che React aggiorni lo stato del componente.

  const updatingRef = useRef(false);

  // Ogni cambio di sessione invalida le risposte asincrone precedenti.
  const accessVersionRef = useRef(0);
  const authorizedUserRef = useRef(null);

  const clearAdminAccess = useCallback(() => {
    authorizedUserRef.current = null;
    setIsAdmin(false);
    setBookings([]);
    setBookingsLoading(false);
    setBookingsError("");
    setBookingActionError("");
    setBookingActionSuccess("");
    setUpdatingBookingId(null);
  }, []);

  const isCurrentAccess = useCallback((version, userId) => (
    accessVersionRef.current === version &&
    authorizedUserRef.current === userId && userId !== null
  ), []);

  const denyAccess = useCallback((accessMessage) => {
    accessVersionRef.current += 1;
    clearAdminAccess();
    setCheckingSession(false);
    setMessage(accessMessage);
  }, [clearAdminAccess]);

  // ==========================================
  // VERIFICA PERMESSI AMMINISTRATORE
  // ==========================================

  const verifyAdmin = useCallback(async (user) => {
    if (!user) {
      return false;
    }

    const { data, error } = await supabase
      .from("admin_users")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) {
      console.error("Errore verifica amministratore:", error);

      throw new Error("Impossibile verificare i permessi di accesso.");
    }

    return Boolean(data);
  }, []);

  // ==========================================
  // VERIFICA SESSIONE INIZIALE
  // ==========================================

  useEffect(() => {
    let active = true;
    let timer;

    const checkAccess = async (version, expectedUserId) => {
      const current = () => active && accessVersionRef.current === version;

      try {
        const { data: { user }, error } = await supabase.auth.getUser();
        if (!current()) return;
        if (error) throw error;

        if (!user || (expectedUserId && user.id !== expectedUserId)) {
          setMessage("");
          return;
        }

        const authorized = await verifyAdmin(user);
        if (!current()) return;

        if (authorized) {
          authorizedUserRef.current = user.id;
          setIsAdmin(true);
          setMessage("");
        } else {
          setMessage("Non hai i permessi per accedere a quest'area.");
        }
      } catch {
        if (current()) setMessage("Impossibile verificare la sessione.");
      } finally {
        if (current()) setCheckingSession(false);
      }
    };

    const scheduleCheck = (expectedUserId) => {
      const version = ++accessVersionRef.current;
      clearAdminAccess();
      setCheckingSession(true);
      window.clearTimeout(timer);
      // Le chiamate Auth restano fuori dal callback sincrono di Supabase.
      timer = window.setTimeout(() => {
        void checkAccess(version, expectedUserId);
      }, 0);
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (!session) {
        window.clearTimeout(timer);
        denyAccess("");
        return;
      }
      scheduleCheck(session.user.id);
    });

    timer = window.setTimeout(() => scheduleCheck(), 0);

    return () => {
      active = false;
      accessVersionRef.current += 1;
      authorizedUserRef.current = null;
      window.clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, [verifyAdmin, clearAdminAccess, denyAccess]);

  // Controllo fresco prima di letture e comandi. Le policy DB restano obbligatorie.
  const requireAdmin = useCallback(async () => {
    const version = accessVersionRef.current;
    const userId = authorizedUserRef.current;
    const current = () => isCurrentAccess(version, userId);

    if (!current()) throw new Error("Accesso amministrativo non disponibile.");

    try {
      const { data: { user }, error } = await supabase.auth.getUser();
      if (!current()) throw new Error("La sessione è cambiata.");
      if (error || !user || user.id !== userId) {
        throw new Error("Sessione scaduta. Effettua nuovamente l'accesso.");
      }
      const authorized = await verifyAdmin(user);
      if (!current()) throw new Error("La sessione è cambiata.");
      if (!authorized) throw new Error("Non hai i permessi per accedere a quest'area.");
      return user;
    } catch (error) {
      if (current()) {
        denyAccess(error instanceof Error ? error.message : "Impossibile verificare i permessi.");
      }
      throw error;
    }
  }, [verifyAdmin, isCurrentAccess, denyAccess]);

  // ==========================================
  // LOGIN AMMINISTRATORE
  // ==========================================

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (loading) return;

    setLoading(true);

    setMessage("");

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        setMessage("Email o password non corretti.");

        return;
      }

      // SIGNED_IN avvia la verifica del ruolo; il login da solo non apre la dashboard.
      setPassword("");
    } catch (error) {
      console.error("Errore durante il login:", error);

      setMessage("Impossibile effettuare l'accesso. Riprova.");
    } finally {
      setLoading(false);
    }
  };

  // ==========================================
  // CARICAMENTO PRENOTAZIONI
  // ==========================================

  const loadBookings = useCallback(async () => {
    const version = accessVersionRef.current;
    const userId = authorizedUserRef.current;
    const current = () => isCurrentAccess(version, userId);
    if (!current()) return false;

    setBookingsLoading(true);

    setBookingsError("");

    try {
      await requireAdmin();
      if (!current()) return false;
      const { data, error } = await supabase
        .from("bookings")
        .select(BOOKING_FIELDS)
        .order("created_at", {
          ascending: false,
        });

      if (!current()) return false;
      if (error) throw error;

      setBookings(data ?? []);

      return true;
    } catch (error) {
      if (!current()) return false;
      console.error("Errore caricamento prenotazioni:", error);

      setBookingsError("Impossibile caricare le prenotazioni. Riprova.");

      return false;
    } finally {
      if (current()) setBookingsLoading(false);
    }
  }, [requireAdmin, isCurrentAccess]);

  // ==========================================
  // CARICAMENTO AUTOMATICO
  // ==========================================

  useEffect(() => {
    if (!isAdmin) return;

    const timer = window.setTimeout(() => {
      void loadBookings();
    }, 0);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isAdmin, loadBookings]);

  // ==========================================
  // AGGIORNAMENTO PRENOTAZIONE
  // ==========================================

  const handleUpdateBooking = async (bookingId, newStatus, confirmProposal = false) => {
    // Controllo stato richiesto

    if (!ALLOWED_STATUSES.includes(newStatus)) {
      setBookingActionError("Operazione non consentita.");

      return false;
    }

    // Impedisce operazioni contemporanee

    if (updatingRef.current) {
      return false;
    }

    // Verifica identificativo

    if (!Number.isSafeInteger(Number(bookingId)) || Number(bookingId) <= 0) {
      setBookingActionError("Identificativo prenotazione non valido.");

      return false;
    }

    const version = accessVersionRef.current;
    const userId = authorizedUserRef.current;
    const current = () => isCurrentAccess(version, userId);
    if (!current()) return false;

    updatingRef.current = true;

    setUpdatingBookingId(bookingId);

    setBookingActionError("");

    setBookingActionSuccess("");

    try {
      const user = await requireAdmin();
      if (!current()) return false;

      if (newStatus === "confirmed") {
        const outcome = await postAdminFunction("confirm-booking", user.id, {
          bookingId: Number(bookingId),
          confirmProposal,
        }, current);
        if (!current() || !outcome) return false;
        const { response, result } = outcome;
        if (!response.ok || !result?.success) {
          throw new Error(result?.message || "Impossibile confermare. Aggiorna l'elenco per verificare lo stato.");
        }

        if (result.emailStatus === "accepted") {
          setBookingActionSuccess("Appuntamento confermato. Email di conferma presa in carico.");
        } else {
          setBookingActionSuccess("Appuntamento confermato.");
          setBookingActionError(result.emailStatus === "disabled"
            ? "L'invio automatico della conferma è disattivato. Avvisa il cliente."
            : "Invio della conferma non verificato. Controlla l'esito prima di contattare il cliente.");
        }
        await loadBookings();
        return true;
      }

      const updates = {
        status: "rejected",
        updated_at: new Date().toISOString(),
        approved_by: null,
        approved_at: null,
      };
      const { data, error } = await supabase.from("bookings")
        .update(updates)
        .eq("id", bookingId)
        .eq("status", "pending")
        .select("id, status")
        .maybeSingle();

      if (!current()) return false;

      // ======================================
      // 5. GESTIONE ERRORI DATABASE
      // ======================================

      if (error) {
        // Sovrapposizione appuntamenti

        if (error.code === "23P01") {
          throw new Error(
            "Impossibile confermare: esiste già un appuntamento confermato in questo orario.",
          );
        }

        // Violazione vincoli database

        if (error.code === "23514") {
          throw new Error(
            "La modifica non rispetta le regole del sistema di prenotazione.",
          );
        }

        throw error;
      }

      // Nessuna prenotazione modificata

      if (!data?.id) {
        throw new Error(
          "La richiesta non è più in attesa oppure non è disponibile. Aggiorna l'elenco.",
        );
      }

      setBookings((previousBookings) =>
        previousBookings.map((booking) =>
          booking.id === data.id ? { ...booking, ...updates } : booking,
        ),
      );
      setBookingActionSuccess("Richiesta rifiutata correttamente.");

      // ======================================
      // 8. SINCRONIZZAZIONE DATABASE
      // ======================================

      await loadBookings();

      return true;
    } catch (error) {
      if (!current()) return false;
      console.error("Errore aggiornamento prenotazione:", error);

      setBookingActionError(
        error instanceof Error
          ? error.message
          : "Impossibile aggiornare la prenotazione.",
      );

      return false;
    } finally {
      updatingRef.current = false;

      if (current()) setUpdatingBookingId(null);
    }
  };
  // ==========================================
  // SALVATAGGIO PROPOSTA NUOVO ORARIO
  // ==========================================

  const handleProposeBooking = async (
    bookingId,
    proposedDate,
    proposedTime,
    proposalNote = "",
    send = false,
  ) => {
    if (updatingRef.current) {
      return false;
    }

    if (!Number.isSafeInteger(Number(bookingId)) || Number(bookingId) <= 0) {
      setBookingActionError("Identificativo prenotazione non valido.");
      return false;
    }

    const version = accessVersionRef.current;
    const userId = authorizedUserRef.current;
    const current = () => isCurrentAccess(version, userId);
    if (!current()) return false;

    updatingRef.current = true;

    setUpdatingBookingId(bookingId);
    setBookingActionError("");
    setBookingActionSuccess("");

    try {
      const user = await requireAdmin();
      if (!current()) return false;
      const outcome = await postAdminFunction("propose-booking", user.id, send
        ? { action: "send", bookingId: Number(bookingId) }
        : { bookingId: Number(bookingId), proposedDate, proposedTime, proposalNote }, current);
      if (!current() || !outcome) return false;
      const { response, result } = outcome;
      if (!response.ok || !result?.success) {
        if (send) await loadBookings();
        throw new Error(result?.message || "Impossibile elaborare la proposta.");
      }

      // Ricarica i dati aggiornati da Supabase.
      const refreshed = await loadBookings();

      if (!current()) return false;
      if (!refreshed) {
        throw new Error(
          "Proposta salvata, ma non è stato possibile aggiornare l'elenco. Premi Aggiorna.",
        );
      }

      setBookingActionSuccess(
        send ? result.message : "Bozza della proposta salvata correttamente. Nessuna email è stata inviata.",
      );

      return true;
    } catch (error) {
      if (!current()) return false;
      console.error("Errore salvataggio proposta:", error);

      setBookingActionError(
        error instanceof Error
          ? error.message
          : "Impossibile salvare la proposta.",
      );

      return false;
    } finally {
      updatingRef.current = false;
      if (current()) setUpdatingBookingId(null);
    }
  };
  // ==========================================
  // AGGIORNAMENTO MANUALE
  // ==========================================

  const handleRefresh = async () => {
    setBookingActionError("");

    setBookingActionSuccess("");

    await loadBookings();
  };

  // ==========================================
  // LOGOUT
  // ==========================================

  const handleLogout = async () => {
    // Revoca subito l'accesso UI, anche se la richiesta di logout è lenta.
    denyAccess("");
    setEmail("");
    setPassword("");

    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    } catch {
      setMessage("Impossibile completare la disconnessione. Riprova prima di lasciare il dispositivo.");
    }
  };

  // ==========================================
  // VERIFICA SESSIONE IN CORSO
  // ==========================================

  if (checkingSession) {
    return (
      <main className="booking-admin">
        <section className="booking-admin__card">
          <span className="booking-admin__eyebrow">STUDIO MARTELLO</span>

          <h1>Area riservata</h1>

          <p>Verifica dell'accesso in corso...</p>
        </section>
      </main>
    );
  }

  // ==========================================
  // DASHBOARD AMMINISTRATIVA
  // ==========================================

  if (isAdmin) {
    return (
      <AdminDashboard
        bookings={bookings}
        loading={bookingsLoading}
        error={bookingsError}
        onRefresh={handleRefresh}
        onLogout={handleLogout}
        onUpdateBooking={handleUpdateBooking}
        onProposeBooking={handleProposeBooking}
        onSendProposal={(id) => handleProposeBooking(id, undefined, undefined, "", true)}
        updatingBookingId={updatingBookingId}
        actionError={bookingActionError}
        actionSuccess={bookingActionSuccess}
      />
    );
  }

  // ==========================================
  // PAGINA LOGIN
  // ==========================================

  return (
    <main className="booking-admin">
      <section className="booking-admin__card">
        <span className="booking-admin__eyebrow">STUDIO MARTELLO</span>

        <h1>Area riservata</h1>

        <p>Accedi per gestire le richieste di appuntamento dello studio.</p>

        <form onSubmit={handleSubmit}>
          {/* EMAIL */}

          <label htmlFor="admin-email">Indirizzo email</label>

          <input
            id="admin-email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="Inserisci la tua email"
            autoComplete="email"
            required
          />

          {/* PASSWORD */}

          <label htmlFor="admin-password">Password</label>

          <input
            id="admin-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Inserisci la password"
            autoComplete="current-password"
            required
          />

          {/* ACCESSO */}

          <button type="submit" disabled={loading}>
            {loading ? "Accesso in corso..." : "Accedi"}
          </button>

          {/* MESSAGGI */}

          {message && (
            <p className="booking-admin__notice" role="alert">
              {message}
            </p>
          )}
        </form>
      </section>
    </main>
  );
};

export default BookingAdminPage;
