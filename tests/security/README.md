# Collaudo di sicurezza isolato

## Risultati di questa sessione

Il solo harness è provato con servizi simulati. Nessun test HTTP/SQL del database è stato eseguito: Docker/Podman e psql non sono disponibili nel PATH, nessuna risposta sulle porte locali 54321/54322/5432, supabase status non trova un engine locale funzionante. Il controllo status è stato ripetuto fuori dal sandbox senza mostrare configurazioni o chiavi. Non sono stati installati runtime o dipendenze.

Non confondere skip con pass e non usare il progetto remoto per far passare i test.

## Preparare il locale

1. Predisporre un engine container locale compatibile con Supabase CLI e il client psql. Non è richiesto un nuovo servizio a pagamento. Questa installazione non è stata eseguita dall'agente.
2. Creare una directory NUOVA per il collaudo e inizializzare un progetto CLI locale separato. Non copiare .env.local, .temp, .netlify, chiavi o dati del progetto collegato alla produzione. Non eseguire link, db push, migration repair o db reset sul repository originale.
3. Avviare soltanto lo stack locale; controllare che tutti gli URL usati siano loopback. Auth/email locali devono usare solo utenti sintetici e intercettazione email locale, senza webhook/provider reali.
4. Caricare una baseline fedele già revisionata: tabelle (tipi/default/NOT NULL), grant per colonna, RLS/policy, vincoli e funzioni/trigger. Manca ancora nel repository una baseline eseguibile completa. Lo snapshot docs/database/snapshots/2026-11-16-booking-functions.sql conserva soltanto le cinque funzioni reali ricevute, con ACL in commento: NON ricrea tabelle, privilegi e policy. Non inventare questi oggetti e non trattare lo snapshot come migrazione completa.
5. Le candidate docs/database/proposals non vanno applicate al remoto. Per il test SQL --candidate il runner le include nella sola transazione locale annullata.

Esempio di avvio, solo dopo aver predisposto l'engine, senza collegamento remoto:

```sh
task_security_dir=$(mktemp -d /private/tmp/fulvio-security.XXXXXX)
cd "$task_security_dir"
"/Users/antoniopuca/Documents/SITI CLIENTI/Sito-Fulvio/node_modules/.bin/supabase" init
"/Users/antoniopuca/Documents/SITI CLIENTI/Sito-Fulvio/node_modules/.bin/supabase" start
```

Gli output CLI possono contenere chiavi LOCALI: non incollarli nella chat. Le configurazioni richieste sotto vanno caricate nella sessione privata locale, senza valori nei comandi condivisi, nei log o nel repository.

## A. Regressioni SQL delle RPC e degli INSERT

Prerequisito: baseline esatta caricata nel solo Supabase locale, connessione owner locale con capacità di creare/rimpiazzare oggetti dentro una transazione. Nessuna credenziale di produzione.

Variabili:

- BOOKING_SECURITY_SQL_LOCAL=1, abilitazione separata dalla suite HTTP.
- BOOKING_TEST_NO_EXTERNAL_EFFECTS=1, attestazione dell'ambiente sintetico.
- BOOKING_TEST_DATABASE_URL, connessione PostgreSQL locale con utente e porta espliciti; ammessi solo 127.0.0.1 o ::1. Nessun parametro URL aggiuntivo.

Dal repository originale:

```sh
node tests/security/run-sql-local.mjs --baseline
node tests/security/run-sql-local.mjs --candidate
```

Senza abilitazione esplicita il runner segnala NON ESEGUITO e non avvia psql. Se abilitato ma psql manca, termina con errore, non con un falso pass. Password passata tramite ambiente al processo figlio, mai negli argomenti shell; output limitato ai nomi/esiti dei test. Il runner elimina opzioni di connessione ereditate che potrebbero cambiare destinazione.

La baseline è attesa fallire sui tre casi proposal_status NULL e sugli INSERT già definitivi. È un'attesa da collaudare, non un risultato già ottenuto. La candidate è attesa respingerli, preservando creazione pending, flusso accepted/declined, consumo/riuso/scadenza/revoca dei token e guard dell'approvazione.

Gli script includono BEGIN/ROLLBACK e il marcatore di sessione del runner. Non ci sono COMMIT: anche le sostituzioni di funzione e i trigger candidati sono annullati. In caso di errore psql chiude la sessione, annullando la transazione aperta. Le sequenze possono comunque avanzare con nextval anche dopo ROLLBACK: non vengono ripristinate; usare un ambiente sacrificabile. Non eseguire questi file nel SQL Editor remoto.

Queste prove SQL usano l'owner locale e claim sintetici per verificare la logica PostgreSQL. NON dimostrano la validazione crittografica dei JWT, il gateway HTTP o l'accesso client RLS: serve anche la suite B.

## B. Autorizzazioni via API Supabase locale

```sh
node --test tests/security/database-isolated.test.mjs
```

Sono preparati 21 casi. Per impostazione predefinita sono tutti saltati e nessun servizio viene contattato.

Configurazione esplicita:

- BOOKING_SECURITY_TEST_ISOLATED=1 e BOOKING_TEST_NO_EXTERNAL_EFFECTS=1.
- BOOKING_TEST_SUPABASE_URL, solo HTTP su 127.0.0.1 o ::1; redirect vietati.
- BOOKING_TEST_ANON_KEY, BOOKING_TEST_SERVICE_ROLE_KEY: solo chiavi locali.
- BOOKING_TEST_USER_TOKEN e BOOKING_TEST_ADMIN_TOKEN di due utenti fittizi distinti.
- BOOKING_TEST_BOOKING_IDS: due ID distinti di richieste sintetiche pending, senza proposta e nello stesso slot futuro.
- BOOKING_TEST_REVOKED_TOKEN, opzionale ma necessario per collaudare revoca immediata: stessa fixture admin, sessione davvero revocata nel locale e JWT non ancora scaduto.
- BOOKING_TEST_EXPIRED_TOKEN, opzionale per il test scadenza: stessa fixture admin e exp già trascorsa.

La membership dell'admin fittizio va predisposta dal solo owner LOCALE. Non ampliare INSERT/DELETE su admin_users per agevolare il setup. Un login con password dell'utente sintetico tramite Auth locale fornisce il token: mai utenti/password reali e mai inviti/email esterne.

La suite verifica: letture e UPDATE anon/non admin, quattro RPC privilegiate per entrambe le identità, colonne fuori contratto, autoattribuzione ruolo, accesso admin, conferma autonoma, revoca/scadenza, due approvazioni concorrenti, approvatore falsificato, rifiuto admin e immutabilità degli esiti definitivi.

Il test di autoattribuzione esegue soltanto POST non privilegiato e GET di controllo. Nessun DELETE di pulizia. Se rileva una possibile elevazione, i test successivi vengono saltati: ricreare l'ambiente locale, senza tentare correzioni con privilegi più ampi.

Le prove concorrenti consumano le due fixture: una viene confermata e l'altra rifiutata. Ricrearle prima di ogni esecuzione. Se mancano le fixture revocata/scaduta, i rispettivi due test restano saltati anche con suite abilitata; dichiarare questa lacuna.

## C. Test dell'harness senza database

```sh
node node_modules/vitest/vitest.mjs run tests/backend/securityHarness.test.mjs --configLoader native --no-cache
```

Undici test verificano il rifiuto dell'autoattribuzione senza DELETE, il rilevamento di una falsa negazione e le protezioni della connessione SQL. Questi test usano mock e non attestano la sicurezza del database.

## Criterio di uscita prima del rilascio

- Baseline riproducibile e revisionata, senza righe cliente/segreti.
- Risultato baseline/candidate realmente ottenuto su PostgreSQL.
- Suite API completa, compresi token revocato ancora valido e scaduto, senza skip essenziali.
- Compatibilità dei grant e verifica della soluzione di revoca prima di qualsiasi proposta di applicazione remota.
- Solo dopo revisione separata: autorizzazione esplicita di eventuali migrazioni remote.

Documentazione ufficiale: https://supabase.com/docs/guides/local-development/cli/getting-started .
