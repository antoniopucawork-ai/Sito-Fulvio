# Sito Fulvio — sicurezza locale e verifiche ancora necessarie

Data: 16 novembre 2026. Repository: `/Users/antoniopuca/Documents/SITI CLIENTI/Sito-Fulvio`.
Branch: `feature/sistema-prenotazioni`, base `27c5a88`; `main` resta `d54084a`.

## Perimetro ed evidenze

- Stato iniziale ricontrollato: 20 commit rispetto a main, nessuna modifica ai file tracciati, 12 file non tracciati preesistenti. Nessuna eliminazione o sovrascrittura di questi ultimi.
- Nessun commit, push, merge, deploy, installazione, migrazione, invio email, modifica di segreti o scrittura su servizi remoti.
- Correzioni preparate e provate una alla volta in una copia temporanea, poi trasferite sul branch di sviluppo previa verifica del contenuto originale dei file.
- Il connettore disponibile non permette query SQL Supabase. Le chiavi applicative locali non vengono usate per leggere dati cliente o per tentare RPC amministrative generiche.
- La presenza storica delle protezioni DB riportata in `docs/database/` resta un'evidenza precedente comunicata dall'utente, non una verifica remota eseguita oggi.

## Audit dei privilegi: matrice e limiti

Admin e non admin usano entrambi il ruolo PostgreSQL `authenticated`: la distinzione deve essere imposta da policy/trigger che verificano l'identità, non dal nome del ruolo DB.

| Identità | Contratto atteso dall'applicazione | Evidenza attuale | Privilegi effettivi oggi |
|---|---|---|---|
| Anonimo | Nessuna lettura di bookings/token/admin_users o modifica amministrativa. Creazione solo tramite percorso pubblico validato | UI e handler controllati con mock; documentazione storica RLS | Non verificati su Supabase |
| Autenticato non admin | Nessuna lettura/modifica bookings, nessuna autoattribuzione del ruolo, nessuna RPC privilegiata | Rifiuto UI e endpoint provato con mock; policy storiche riportate | Non verificati su Supabase |
| Amministratore | SELECT bookings, SELECT della propria appartenenza, approvazione/rifiuto manuale e proposta bozza | UI e endpoint con controlli di identità/ruolo; UPDATE diretto ancora dipendente dal DB | SELECT/INSERT/UPDATE/DELETE, colonne e RLS da acquisire |
| Servizio backend | Letture operative e RPC previste; operazioni privilegiate solo dopo i controlli del relativo endpoint | Credenziali server separate dal browser; confini applicativi testati | Grant, EXECUTE, owner, search_path e bypass da acquisire |

Non compilare le caselle mancanti deducendo i grant dal codice. Un grant UPDATE non dimostra che RLS consenta una riga; il contrario vale per un'interfaccia che nasconde un pulsante.

### Query manuali, senza modificare il database

Aprire `docs/database/read-only-queries.md` nel SQL Editor del progetto corretto.

1. Eseguire Q1, Q3, Q4 e Q5, ciascun gruppo entro `BEGIN TRANSACTION READ ONLY;` e `ROLLBACK;` nella stessa sessione. Sono query di metadati e non leggono righe cliente.
2. Q1 verifica RLS e proprietà delle RPC; Q3 inventaria trigger/vincoli; Q4 individua grant diretti, PUBLIC, ruoli ed ereditarietà; Q5 produce privilegi effettivi, comprese colonne UPDATE ed EXECUTE.
3. Per le espressioni RLS, il corpo del guard e le RPC occorre anche Q8, limitata agli oggetti realmente individuati. Prima di condividere definizioni, il responsabile deve verificarne l'assenza di segreti. Non condividere token, hash di token, dati Auth o righe cliente.
4. Q2 completa tipi e colonne. Q6/Q7 completano dipendenze e storia delle migrazioni se servono alla baseline.
5. Non eseguire RPC di dominio, UPDATE di prova, GRANT/REVOKE o migrazioni sul progetto reale.

Sono necessari i risultati, non la sola conferma che le query possono essere eseguite. Alla chiusura di questa attività non sono disponibili nuovi risultati SQL.

## Protezioni già presenti e preservate

- Supabase Auth e verifica dell'appartenenza ad admin_users.
- Dati amministrativi caricati solo dopo autorizzazione iniziale.
- Endpoint propose-booking: verifica del Bearer presso Auth e del ruolo server prima delle query bookings.
- Creazione: validazione Netlify, limiti del corpo, inoltro alla Edge con segreto interno e controllo Turnstile sul server.
- Campi status/durata/approvazione del cliente non inoltrati alla RPC di creazione.
- Conferma/rifiuto soltanto come comandi amministrativi espliciti, filtrati per pending.
- Buffer aziendali di 90 minuti prima/dopo e intervalli a contatto non sovrapposti.
- Disponibilità pubblica senza dati identificativi cliente.
- Endpoint locale di risposta proposta: POST, token hashato, decisioni accepted/declined; nessun comando applicativo confirmed.

La risposta JSON pending o il messaggio "non ancora confermato" non dimostrano il comportamento delle RPC remote.

## Difetti dimostrati e correzioni locali

### 1. P1 — Sessione UI e risposte asincrone obsolete

File: `src/pages/admin/BookingAdminPage.jsx`, test aggiunto accanto al componente.

Cinque test erano rossi sul codice iniziale: autorizzazione tardiva dopo SIGNED_OUT, cambio identità senza ricontrollo, logout lento che lasciava la dashboard visibile, ruolo revocato prima di un comando senza chiusura UI, refresh senza ricontrollo Auth.

Correzione: generazione di accesso per invalidare risposte obsolete, cancellazione immediata dei dati al logout/cambio sessione, nuova verifica del ruolo sugli eventi Auth, controllo fresco prima di letture e comandi, scarto dei risultati appartenenti a sessioni precedenti. Il login da solo non imposta più isAdmin. Nessuna nuova route o redirect necessario.

I test aggiuntivi includono il login tramite eventi Auth, letture tardive dopo un nuovo accesso e fallimento del controllo permessi. La dashboard presentazionale è simulata; route React Router e pagina amministrativa sono reali.

Non è dimostrato un aggiramento delle policy DB: il difetto provato riguarda la barriera React e lo stato riservato già ricevuto dal browser.

### 2. P1 — Sovrascrittura proposta durante invio/concorrenza

File: `netlify/functions/propose-booking.mjs`, test backend aggiornato.

Prima: una proposta sending veniva salvata di nuovo come draft; il PATCH non includeva la proposta letta nel filtro. Mancava inoltre il limite complessivo del corpo.

Correzione: blocco sending/sent/accepted; PATCH condizionato a stato, date/orari proposta, istante invio e updated_at letti; aggiornamento di updated_at; risposta 409 se nessuna riga coincide; limite 10 KB prima del parsing JSON. Non vengono inserite note personali nei parametri URL.

Limite: il confronto REST e la compatibilità con trigger/RPC esistenti richiedono un test sul DB isolato. Ogni altro percorso che modifica la bozza deve aggiornare updated_at. Nessuna nuova garanzia transazionale fra richiesta HTTP e invio email viene dichiarata.

### 3. P1 — Perdita di secondi e microsecondi nella dashboard

File: `src/components/Admin/adminBookingUtils.js` e relativo test.

Sei casi di precisione fallivano nella UI mentre erano già coperti sul backend. Correzione: riuso del modulo aritmetico puro bookingTime.mjs già presente, con intervalli esatti in microsecondi. Le durate, i buffer e le fasce restano invariati. Nessun codice che legge credenziali è importato da quel modulo.

### 4. P1 — Test Turnstile dipendente da configurazione reale

File: `supabase/functions/_shared/verifyTurnstile.test.ts`.

Il vecchio test falliva senza TURNSTILE_SECRET_KEY. Ora la lettura della configurazione e fetch sono simulati e ripristinati; non vengono lette/modificate variabili reali. Verificati input errati, dominio, esito provider, configurazione assente, JSON malformato, HTTP 500 e timeout. Nessun cambiamento all'helper di produzione.

## Test e verifiche eseguiti

| Controllo | Risultato |
|---|---|
| Baseline Vitest | 318 passati, 12 file |
| Vitest dopo correzioni e nuovi test | 371 passati, 15 file |
| Test amministrativi | 12 passati; Supabase e dashboard presentazionale simulati |
| Test Deno Turnstile | 15 passati, anche con type check, senza permessi rete/env |
| Deno check Edge create-booking | Passato con dipendenze già in cache; nessun download |
| ESLint | Passato; il TypeScript Edge è controllato separatamente con Deno |
| Build Vite | Passata in memoria, nessuna scrittura in dist |
| Verifica browser bundle | Chiave configurata di tipo pubblico; nessun valore privilegiato locale nei chunk JS generati |
| Node, suite DB isolato | 9 saltati intenzionalmente; 0 prove eseguite sul DB |
| Supabase reale / email reali | Non eseguiti |

I test backend Vitest usano runtime Node e HTTP simulato. I nuovi test di create-booking e respond-booking-proposal dimostrano i rispettivi confini applicativi, non la correttezza SQL. Rimane l'avviso jsdom preesistente su window.scrollTo, senza fallimenti.

Il controllo bundle riguarda i valori privilegiati disponibili nella configurazione locale e la build esaminata; non certifica variabili di Netlify, cronologia Git o deploy precedenti.

### Comandi locali ripetibili

```sh
node node_modules/vitest/vitest.mjs run --configLoader native --no-cache
node node_modules/eslint/bin/eslint.js .
deno test --no-config --no-lock --cached-only supabase/functions/_shared/verifyTurnstile.test.ts
deno check --no-config --no-lock --cached-only supabase/functions/create-booking/index.ts
node --test tests/security/database-isolated.test.mjs
```

L'ultimo comando salta tutte le prove per impostazione predefinita.

## Suite preparata per Supabase isolato

`tests/security/database-isolated.test.mjs` rifiuta URL esterne, redirect e qualsiasi endpoint diverso da HTTP loopback letterale. È fuori dall'include Vitest e richiede BOOKING_SECURITY_TEST_ISOLATED=1.

Prerequisiti, senza usare credenziali di produzione:

- Supabase locale sacrificabile con schema/policy/trigger recuperati dal contratto reale, non una baseline inventata.
- Utente fittizio non admin, admin fittizio, relativi access token, anon key e service key locali.
- Due prenotazioni fittizie pending, senza proposta, nello stesso slot futuro e con stessa modalità/durata. I relativi ID vanno forniti esplicitamente.
- Nessuna integrazione email/webhook con effetti reali: conferma esplicita BOOKING_TEST_NO_EXTERNAL_EFFECTS=1.
- Eventuale token admin realmente revocato nello stesso ambiente per la prova specifica.

Variabili lette solo quando la suite è abilitata: BOOKING_TEST_SUPABASE_URL, BOOKING_TEST_ANON_KEY, BOOKING_TEST_USER_TOKEN, BOOKING_TEST_ADMIN_TOKEN, BOOKING_TEST_SERVICE_ROLE_KEY, BOOKING_TEST_BOOKING_IDS; BOOKING_TEST_REVOKED_TOKEN è opzionale. Non commettere questi valori, non inserirli in comandi condivisi o log.

Le prove verificano letture anon/non admin, UPDATE anon/non admin, autoattribuzione del ruolo, lettura admin, conferma autonoma del cliente, token revocato e approvazioni concorrenti. RLS può correttamente rispondere con un array vuoto invece di HTTP 403.

La prova concorrente consuma le fixture lasciandone una confirmed. Ricrearle prima di ripetere la suite. La prova di autoattribuzione rimuove con il solo servizio locale l'eventuale ruolo creato abusivamente sull'utente fittizio che il preflight ha verificato non admin. Non eseguire la suite su dati riutilizzabili o reali.

Non sono ancora automatizzati i casi SQL di buffer aziendale concorrente, accettazione/riuso/scadenza token proposta, privilegi per colonna e validazione completa delle RPC. Restano nella checklist DB esistente.

## Blocchi e prossima decisione

**P0 aperti prima dell'uso reale:**

1. Permessi effettivi, corpi RPC/trigger, RLS e invarianti di approvazione ancora da verificare attualmente e collaudare in isolamento.
2. Revoca immediata dell'accesso tramite API diretta ancora da provare: un access token JWT può sopravvivere al logout fino alla scadenza. Per il requisito forte va verificata anche la validità della session_id sul confine server/DB; non basta il controllo React.
3. Invio in produzione ancora disabilitato e flusso delle proposte ancora incompleto. Non abilitarli prima della verifica fondamentale richiesta.

Restano inoltre idempotenza della creazione, notifiche al cliente/recupero invii, limiti antiabuso effettivi, configurazioni remote, packaging delle funzioni vuote, eccezioni di disponibilità e informativa. Non sono state introdotte correzioni speculative per questi punti.

**Prossimo singolo intervento:** acquisire Q1/Q3/Q4/Q5 e completare la matrice dei privilegi, poi ottenere le definizioni revisionate Q8 del guard e delle policy. Eventuali correzioni SQL saranno una proposta separata, mai un'applicazione automatica.

Fonti per il limite JWT: https://supabase.com/docs/guides/auth/sessions e https://supabase.com/docs/reference/javascript/auth-signout .
