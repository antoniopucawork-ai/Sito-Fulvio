# Proposte SQL da revisionare — NON applicate

Le due candidate non sono in supabase/migrations e non sono richiamate dal build o da npm test. Non eseguirle sul progetto remoto durante questo collaudo.

## 01 — Confronti NULL

Ogni candidate richiede una transazione esterna e verifica prima il fingerprint delle funzioni originali; in caso di differenza si ferma senza sovrascriverle.

La fonte è lo snapshot RPC del 16 novembre 2026, fornito dal proprietario dopo la lettura del database reale. Sono cambiati soltanto tre predicati:

- prepare_booking_proposal_send: proposal_status IS DISTINCT FROM 'draft'.
- complete_booking_proposal_send: proposal_status IS DISTINCT FROM 'sending'.
- respond_to_booking_proposal: proposal_status IS DISTINCT FROM 'sent'.

Con NULL, il precedente confronto <> non è TRUE e il relativo IF può non respingere il record. La colonna è nullable e il resto dei vincoli non impone la coerenza tra proposal_status e proposed_date/time. Il caso è ammesso al backend privilegiato, non direttamente ai client normali.

Non si cambiano firma, proprietario atteso, SECURITY DEFINER, search_path, durata/scadenza dei token, lock o ACL. CREATE OR REPLACE preserva le ACL di funzioni esistenti; la candidate presuppone le firme già presenti e va confrontata con una definizione aggiornata prima di qualsiasi futura applicazione.

Test predisposto: tre stati NULL, confronto baseline/candidate dentro una transazione locale con ROLLBACK. In questa sessione non eseguito per assenza del motore locale; non dichiarare la candidate convalidata.

## 02 — Inserimenti sempre pending

Un nuovo BEFORE INSERT rifiuta status diversi da pending e approved_by/approved_at valorizzati, anche per il servizio privilegiato. Il guard UPDATE rimane identico: la conferma continua a richiedere auth.uid() appartenente ad admin_users.

create_booking_request continua a inserire pending e ora esplicita NULL nei due campi di approvazione, senza affidarsi ai default. Il nuovo trigger è SECURITY INVOKER, search_path vuoto e nessun accesso a servizi esterni. Non si modificano righe già esistenti. Le fixture/importazioni storiche confirmed richiederebbero una procedura separata, non una scappatoia aggiunta al trigger.

Il nuovo nome guard_booking_insert() deve essere libero: CREATE fallisce in caso di collisione invece di sovrascrivere oggetti. Non c'è DROP IF EXISTS. Il solo nuovo oggetto ha EXECUTE esplicitamente limitato al proprietario e service_role; non si cambiano i ruoli gestiti dalla piattaforma.

Test predisposti: creazione RPC regolare, INSERT confirmed/rejected/cancelled e pending con approvazione valorizzata, rifiuto dell'UPDATE confirmed senza UID amministratore. Non eseguiti su PostgreSQL in questa sessione.

## Grant distruttivi: proposta condizionata, nessuna revoca preparata per esecuzione automatica

| Oggetto | Uso osservato nel codice/RPC | Grant da conservare finché verificati | Grant candidati alla rimozione dopo verifica |
|---|---|---|---|
| bookings | SELECT disponibilità; PATCH bozza; RPC creazione/risposta | SELECT/UPDATE del servizio, EXECUTE RPC; INSERT diretto da riesaminare dopo il guard | DELETE, TRUNCATE, TRIGGER, REFERENCES e MAINTAIN se effettivamente presente |
| admin_users | SELECT della membership per autorizzare | SELECT; nessun ampliamento INSERT/UPDATE/DELETE | TRUNCATE, TRIGGER, REFERENCES e MAINTAIN se presente |
| booking_proposal_tokens | SELECT/INSERT/UPDATE dalle RPC SECURITY DEFINER | Conservare inizialmente i grant attuali delle RPC; non confondere owner e caller | TRUNCATE, TRIGGER, REFERENCES e MAINTAIN se presente |

Ricerca nel repository: nessun uso operativo di DELETE, TRUNCATE o CREATE TRIGGER; il DELETE del solo test di autoattribuzione è stato rimosso. Le RPC aggiornano e revocano token, non li cancellano. Non è una prova dell'assenza di dipendenze esterne, job di retention o procedure del proprietario.

Compatibilità necessaria prima di proporre REVOKE eseguibili:

1. Identificare grant/owner esatti e distinguere permessi di tabella e colonna.
2. Verificare eventuali job, backup, retention, integrazioni e procedure esterne senza esportarne segreti.
3. Eseguire in isolamento tutte le RPC con il chiamante reale service_role; il fatto che l'owner postgres abbia BYPASSRLS non trasferisce i suoi grant al caller.
4. Rivedere i default per i soli oggetti applicativi del ruolo creatore. Non alterare automaticamente supabase_admin o default globali di servizi gestiti.
5. Solo dopo: proposta object-level separata, con risultati prima/dopo. Nessun ALTER ROLE, nessuna revoca generica ON ALL TABLES.

## Revoca amministrativa: soluzione proporzionata proposta

- Logout frontend: cancella immediatamente UI e risposte obsolete; già implementato e testato con mock. Non annulla transazioni già inviate.
- Scadenza JWT: il gateway controlla exp. Ridurre TTL limita una finestra, non realizza revoca immediata.
- Revoca server-side: un JWT non ancora scaduto può restare utilizzabile. Le attuali policy verificano membership, non session_id.

Proposta minima, senza sostituire lo stack: helper booleano amministrativo SECURITY DEFINER con search_path vuoto che verifica membership e che session_id del JWT appartenga allo stesso auth.uid() in auth.sessions. Nessun parametro per cercare altri utenti e nessuna restituzione di righe Auth. EXECUTE limitato ai chiamanti necessari; non concedere SELECT su auth.sessions ai client.

Usare l'helper nelle policy SELECT/UPDATE bookings. L'endpoint propose-booking usa service_role e bypassa RLS: deve verificare lo stesso requisito usando il JWT originale prima delle proprie operazioni privilegiate. Non basta aggiungere il controllo solo a React o solo alla policy. Mantenere il guard dell'approvatore e il controllo dello stato pending.

Prima di redigere la migrazione dell'helper: verificare forma/tipi dei claim session_id, struttura e permessi dell'Auth locale corrispondente alla produzione, semantica effettiva di signOut nella versione adottata. Membership e sessione devono fallire in modo chiuso; niente policy che richiamino ricorsivamente sé stesse. Non promettere l'annullamento di una richiesta già in esecuzione al momento della revoca.

Test richiesto: token admin copiato prima del logout, sessione revocata, exp ancora futura; GET/PATCH/RPC amministrative devono essere negati. Il test ora rifiuta un token già scaduto, che avrebbe dato un falso positivo. Nessuna nuova policy/helper è stata applicata o aggirata localmente.

Fonti: https://supabase.com/docs/guides/auth/sessions ; https://www.postgresql.org/docs/current/sql-createfunction.html ; https://www.postgresql.org/docs/current/sql-alterdefaultprivileges.html .
