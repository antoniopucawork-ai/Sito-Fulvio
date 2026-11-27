# Collaudo di sicurezza isolato

## Ambiente locale isolato

Il progetto Compose in `tests/security/local/compose.yaml` comprende i servizi necessari alle prove API e SQL: PostgreSQL, Auth, PostgREST, Kong e Mailpit. Usa le versioni già disponibili dal precedente ambiente CLI. L'immagine PostgreSQL e Auth inizializzano gli oggetti nativi. Lo script locale assegna credenziali sintetiche a due ruoli nativi e non crea oggetti applicativi.

Kong e la UI Mailpit pubblicano soltanto `127.0.0.1:55421` e `127.0.0.1:55424`. PostgreSQL, Auth, PostgREST e SMTP non hanno porte host. La rete di servizio è interna. Una seconda rete collega solo Kong e Mailpit per permettere a Docker Desktop di pubblicare le due porte su loopback. Auth usa Mailpit come unico SMTP. Lo stack non incorpora Studio, Storage, Realtime o Edge Runtime. Le prove di integrazione di Netlify e Turnstile richiedono i rispettivi mock.

### Avvio e verifica

Dalla radice del repository, con Docker Desktop locale su socket Unix:

```sh
task_security_runtime=$(node tests/security/local/prepare.mjs)
task_security_compose() {
  docker compose --env-file "$task_security_runtime/compose.env" \
    -f tests/security/local/compose.yaml "$@"
}
task_security_compose up -d --wait --wait-timeout 85 --pull never
node tests/security/local/verify.mjs "$task_security_runtime/compose.env"
```

`prepare.mjs` genera un progetto Compose distinto e credenziali sintetiche nella directory temporanea privata. Conservare il suo percorso per riavviare lo stesso progetto o fermarlo. Usare una sessione senza variabili Compose o Docker che cambino progetto, file, profili o contesto. Evitare `docker compose config` e `docker inspect` senza filtri nei log condivisi: mostrano anche valori sensibili.

`verify.mjs` verifica i container effettivi, i mapping, gli accessi TCP sulle interfacce del Mac e quattro risposte HTTP. Eseguire la verifica a ogni avvio, prima di caricare la baseline o abilitare i test. In caso di errore di isolamento, fermare subito il progetto con `task_security_compose stop`. Il precedente `supabase start --network-id` aveva pubblicato porte wildcard su questo host.

Per il client PostgreSQL nativo e una verifica di catalogo senza dati:

```sh
task_security_compose exec -T db psql --version
task_security_compose exec -T db psql -X --no-password -U postgres -d postgres \
  --set=ON_ERROR_STOP=1 \
  --command="SELECT to_regclass('auth.users'), to_regclass('auth.sessions')"
```

Questo comando serve ai controlli preliminari. Per caricare la baseline ed eseguire le regressioni con il client nel container, usare il runner Compose documentato nella [baseline](../../docs/database/baseline/README.md). Il runner host descritto sotto conserva la propria validazione della destinazione loopback.

### Baseline e chiusura

Preparare la baseline dagli export originali del catalogo, con tabelle, tipi, default, vincoli, policy, trigger, ACL a livello di oggetto e di colonna, ruoli e definizioni delle funzioni. Lo snapshot in `docs/database/snapshots/2026-11-16-booking-functions.sql` contiene cinque funzioni e annotazioni ACL. La baseline completa deve rimanere separata dalle migrazioni automatiche e va caricata solo dopo la verifica dello stack. Usare esclusivamente fixture sintetiche e nessuna configurazione del progetto di produzione.

Al termine eseguire `task_security_compose stop`. Il volume del database resta disponibile per un avvio successivo con gli stessi file temporanei. I volumi del precedente ambiente Supabase CLI rimangono separati.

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

La modalità baseline verifica creazione pending, flusso accepted/declined, consumo/riuso/scadenza/revoca dei token e guard dell'approvazione. La modalità candidate esercita anche il rifiuto degli stati proposta NULL e degli INSERT definitivi o con metadati di approvazione.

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
