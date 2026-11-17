# Architettura e contratto applicativo

Per origine e limiti delle evidenze vedere [README](README.md). Le righe si riferiscono al working tree del 4 novembre 2026.

## Componenti e flussi effettivamente presenti (L)

```text
React pubblico
  → Netlify create-booking
    → validazione server e inoltro con segreto interno
    → Supabase Edge Function create-booking
      → verifica Turnstile
      → RPC create_booking_request
    → notifica email di nuova richiesta allo studio

React amministrativo
  → Supabase Auth
  → SELECT admin_users e bookings tramite client browser
  → UPDATE diretto bookings per approvare o rifiutare
  → Netlify propose-booking
    → verifica identità e appartenenza amministrativa
    → lettura disponibilità e PATCH della bozza con ruolo di servizio

Risposta del cliente (componente locale parziale)
  → Netlify respond-booking-proposal
    → hash del token ricevuto
    → RPC respond_to_booking_proposal
```

L'helper email delle proposte è presente ma non ha chiamanti nel codice esaminato. Non esiste ancora il flusso applicativo completo di invio e risposta. Le RPC di preparazione e completamento dell'invio esistono sul DB (U), ma non sono chiamate dal codice locale: non confondere disponibilità nel database e integrazione end-to-end.

## Responsabilità e confini

| Livello | Responsabilità osservata | Protezione/limite |
|---|---|---|
| React pubblico | Selezione e raccolta dati, Turnstile, invio HTTP | Validazione UX; non è autorità per permessi, durata o conferma |
| React admin | Login, consultazione, comandi manuali | Verifica UI supplementare; UPDATE diretto deve essere protetto dal DB |
| Netlify | Endpoint pubblici/admin, validazione, query con service role, notifiche | Deve autorizzare prima delle operazioni privilegiate; RLS non basta a limitare il ruolo di servizio |
| Supabase Edge Function | Confine server interno, verifica antispam e chiamata RPC | Non sostituisce i vincoli PostgreSQL |
| PostgreSQL | Persistenza, policy, funzioni e vincoli | Autorità finale per integrità e concorrenza; comportamento esatto da recuperare |

La validazione browser/server/DB è una duplicazione intenzionale di sicurezza. Si possono condividere regole pure, preservando tutti i controlli ai confini.

## Contratto di lettura e modifica

Evidenza: [BookingAdminPage.jsx](../../src/pages/admin/BookingAdminPage.jsx), righe 12–35, 85–103, 233–262 e 343–365.

Campi letti da `bookings`:

```text
id, created_at, first_name, last_name, email, phone,
appointment_type, appointment_date, appointment_time, duration_minutes,
status, company_name, company_address, notes,
approved_by, approved_at, updated_at, google_event_id,
proposed_date, proposed_time, proposal_note, proposal_sent_at, proposal_status
```

Il codice non dimostra tipi, nullabilità, default, FK o significato completo di `google_event_id`.

- `admin_users`: SELECT di `user_id` per verificare l'appartenenza amministrativa.
- Approvazione/rifiuto: UPDATE di `status`, `updated_at`, `approved_by`, `approved_at`, filtrato per `id` e `status = pending`.
- Disponibilità pubblica: SELECT di orario, durata e modalità dei soli appuntamenti `confirmed` nella data richiesta; nessun dato cliente restituito dal relativo endpoint.
- Bozza alternativa: PATCH di `proposed_date`, `proposed_time`, `proposal_note`, `proposal_status = draft`, `proposal_sent_at = null`.
- Nessun accesso diretto dal browser a `booking_proposal_tokens` compare nel codice.

## Contratto delle RPC

| RPC | Chiamante locale | Contratto osservabile |
|---|---|---|
| `create_booking_request` | Edge Function, riga 277 | Parametri nominati riportati sotto; `data` restituito come bookingId, tipo SQL non noto |
| `guard_booking_approval` | Nessuna chiamata applicativa diretta | Collegamento al trigger indicato dalle informazioni utente; definizione da acquisire |
| `prepare_booking_proposal_send` | Nessuno | Esistenza e sicurezza note (U); firma, risultato e transizioni non noti |
| `complete_booking_proposal_send` | Nessuno | Esistenza e sicurezza note (U); firma, risultato e transizioni non noti |
| `respond_to_booking_proposal` | Netlify, file non tracciato, righe 130–180 | Riceve hash e decisione; il chiamante si aspetta JSON con `success: true` |

```text
create_booking_request:
  p_first_name, p_last_name, p_email, p_phone,
  p_appointment_type, p_appointment_date, p_appointment_time,
  p_company_name, p_company_address, p_notes

respond_to_booking_proposal:
  p_token_hash, p_response
```

I tipi, gli overload e i default dei parametri devono provenire dal catalogo, non dal JavaScript.

## Regole da preservare

Evidenze locali: [bookingConfig.js](../../src/data/bookingConfig.js), [bookingValidation.mjs](../../netlify/functions/_lib/bookingValidation.mjs), [get-availability.mjs](../../netlify/functions/get-availability.mjs), [propose-booking.mjs](../../netlify/functions/propose-booking.mjs).

- Video: 30 minuti; studio e azienda: 60 minuti (L).
- Lunedì–venerdì, 09:00–13:00 e 14:30–18:30 (L).
- Il frontend non determina la durata fidata o lo stato persistito (L).
- Le richieste sono trattate dall'applicazione come `pending`; nessuna conferma automatica deve essere introdotta (L + requisito).
- La disponibilità considera occupanti soltanto le prenotazioni confermate (L).
- Viaggio aziendale: 90 minuti prima e dopo nelle funzioni Netlify (L) e nel vincolo di esclusione confermato dall'utente (U).
- Il fuso server delle validazioni temporali è `Europe/Rome` (L). Espressione temporale esatta del DB non acquisita (N).

Non modificare l'interpretazione dei buffer: la UI attuale non li considera nel conflitto, ma la correzione futura deve allinearsi alla regola esistente. Non cambiare incidentalmente fasce, allineamento slot o intervalli di viaggio.

## Proposte e conferma manuale

| Stato | Codice locale | Database |
|---|---|---|
| `draft` | Salvataggio/modifica disponibili | Definizione e transizioni complete da recuperare |
| `sending` | Mancano orchestrazione e blocco esplicito nel salvataggio bozza | RPC preparazione/completamento presenti; comportamento non acquisito |
| `sent` | Visualizzazione; blocco nuova proposta | Vincolo sugli stati presente; valori esatti da acquisire |
| `accepted` | Visualizzazione e endpoint risposta parziale; approvazione finale alternativa assente | Effetti reali della RPC da acquisire |
| `declined` | Endpoint predisposto; rappresentazione UI dedicata assente | Effetti reali della RPC da acquisire |

Il nome `bookings_proposal_status_check` non prova da solo quali valori siano ammessi. L'accettazione del cliente non deve confermare automaticamente l'appuntamento. Il testo dell'endpoint lo dichiara, ma l'invariante DB deve essere confermato dal corpo SQL e dai test.

## Limiti locali ancora presenti

- `adminBookingUtils.js:128`: conflitto calcolato senza viaggio; evidenza A/L, non prova di violazione del vincolo DB.
- `AdminDashboard.jsx:77`: qualsiasi proposta valorizzata impedisce l'approvazione, anche quando accettata; manca il comando finale per l'alternativa.
- `propose-booking.mjs:471,615`: `sending` non bloccato e PATCH privo di confronto sullo stato/versione della proposta. Possibili protezioni DB aggiuntive non ancora lette.
- `BookingPage.jsx:143`: invio disponibile soltanto con `import.meta.env.DEV`.
- `get-availability.mjs:333`: manca filtro degli slot passati; validazione creazione resta separata.
- `eslint.config.js:10`: regole configurate per JS/JSX, non per le funzioni MJS.

Questi punti sono materiale per una fase successiva, non autorizzazioni a intervenire.
