import { useEffect, useState } from "react";
import "./BookingPage.css";

const readToken = () => window.location.hash.match(/^#token=([a-f0-9]{64})$/)?.[1] ?? null;

export default function BookingProposalResponsePage() {
  const [token, setToken] = useState(readToken);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    if (token && window.location.hash) {
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    }
  }, [token]);

  async function respond(response) {
    if (!token || loading) return;
    setLoading(true);
    setFeedback(null);
    try {
      const result = await fetch("/.netlify/functions/respond-booking-proposal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, response }),
        signal: AbortSignal.timeout(15000),
      });
      const body = await result.json();
      if (!result.ok || body.success !== true) {
        setFeedback({ error: true, message: body.message || "Impossibile registrare la risposta." });
        return;
      }
      setToken(null);
      setFeedback({
        error: false,
        message: response === "accepted"
          ? "Proposta accettata. Attendi la conferma dello studio."
          : "Rifiuto registrato.",
      });
    } catch {
      setFeedback({ error: true, message: "Risposta non verificata. Riprova o contatta lo studio." });
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="booking-page">
      <section className="booking-page__content">
        <div className="booking-page__container">
          <h1>Proposta di appuntamento</h1>
          {token && (
            <div className="booking-page__options">
              <button className="booking-page__option" type="button" disabled={loading} onClick={() => respond("accepted")}>
                Accetta la proposta
              </button>
              <button className="booking-page__option" type="button" disabled={loading} onClick={() => respond("declined")}>
                Rifiuta la proposta
              </button>
            </div>
          )}
          {feedback ? <p role={feedback.error ? "alert" : "status"}>{feedback.message}</p>
            : !token && <p role="alert">Apri il collegamento ricevuto via email per rispondere.</p>}
        </div>
      </section>
    </main>
  );
}
