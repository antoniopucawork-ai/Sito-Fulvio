# Rilascio controllato del sistema di prenotazione

Il responsabile del rilascio è Antonio. Tutte le azioni sui provider, dalla creazione dell'ambiente di prova alla pubblicazione, richiedono autorizzazione esplicita. Mantenere disabilitati invio pubblico e consegna reale fino alle rispettive approvazioni. Le candidate restano fuori dalle migrazioni automatiche.

## Condizioni di ingresso

1. Registrare commit di rilascio, ID del deploy Netlify corrente, ref dei due progetti Supabase, versione e copia della Edge Function corrente. Usare un checkout per ambiente senza file di configurazione dell'altro progetto. Conservare i segreti nei pannelli, senza allegarli al verbale.
2. Verificare disponibilità dei piani gratuiti e margine per un rollback. Sospendere il lavoro hosted se per proseguire servono upgrade, extra a consumo, un nuovo dominio o accesso su un piano diverso dal Free.
3. Per la produzione Antonio esegue, in sola lettura, [booking-hosted-preflight.sql](booking-hosted-preflight.sql). Il progetto di staging vuoto usa i controlli del relativo pacchetto. Archiviare i risultati di catalogo e la definizione revisionata delle funzioni e policy necessarie al rollback. Evitare esportazioni di utenti, prenotazioni o token e non copiare dati tra i progetti.
4. Fermarsi se versione, owner, fingerprint, policy, trigger o grant differiscono dalla baseline applicativa. Confrontare le membership di `postgres`, `authenticator`, `anon`, `authenticated` e `service_role`, gli ACL/default ACL degli oggetti creati da `postgres` e l'accesso effettivo del definer ad Auth. Servono PostgreSQL 16 o superiore per `pg_input_is_valid`, lettura delle tre colonne attese di `auth.sessions`, `auth.uid()` con esito UUID, `auth.jwt()` con esito JSONB e accesso del proprietario senza RLS attiva su `auth.sessions` e `admin_users`. La baseline sintetica con `MAINTAIN` richiede PostgreSQL 17. Verificare anche che gli admin esistenti accedano con Supabase Auth e un JWT con `session_id`, senza salvare il JWT.
5. Fermarsi se l'inventario evidenzia proposte incomplete, accettate ormai passate, approvazioni anomale oppure invii in corso. Accertare che job, integrazioni e import esistenti non inseriscano prenotazioni già definitive. Le candidate conservano le righe già presenti e cambiano il trattamento dei nuovi inserimenti e delle future transizioni. Evitare correzioni automatiche dei dati. La visita aziendale conserva 60 minuti e un buffer di 90 minuti prima e dopo.

## Configurazione per ambiente

| Contesto | Nomi | Valore o verifica da registrare |
| --- | --- | --- |
| Netlify, Builds | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_TURNSTILE_SITE_KEY` | URL HTTPS e chiavi pubbliche dello stesso ambiente. Possono apparire nel bundle |
| Netlify, Builds | `NODE_VERSION` | Major 24, verificata nel build locale |
| Netlify, Builds | `VITE_BOOKING_SUBMISSION_ENABLED` | `false` sul deploy pubblico di attesa |
| Netlify, Functions | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Stesso ref di Builds. La chiave pubblica accompagna il JWT admin. Il runtime supporta secret moderna e credenziale service-role legacy |
| Netlify, Functions | `BOOKING_INTERNAL_SECRET`, `BOOKING_SUBMISSION_ENABLED` | Segreto distinto per progetto e identico all'omologo Edge. Flag `false` sul deploy pubblico di attesa |
| Netlify, Functions | `BOOKING_NOTIFICATION_EMAIL_MODE`, `RESEND_API_KEY`, `BOOKING_SENDER_EMAIL`, `BOOKING_NOTIFICATION_EMAIL` | In attesa usare `disabled`. In preproduzione usare `test`, mittente ammesso e destinatario simulato Resend |
| Netlify, Functions | `BOOKING_PROPOSAL_EMAIL_MODE`, `BOOKING_PROPOSAL_TEST_EMAIL`, `BOOKING_PROPOSAL_PUBLIC_ORIGIN` | In attesa usare `disabled`. In preproduzione usare `test`, destinatario simulato e origine HTTPS privata esatta, senza path |
| Supabase Edge | `BOOKING_INTERNAL_SECRET`, `TURNSTILE_SECRET_KEY`, `BOOKING_TURNSTILE_HOSTNAME` | Segreto condiviso con Netlify, secret del widget dello stesso ambiente e hostname esatto, senza schema o porta |
| Supabase Edge, forniti dalla piattaforma | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Verificare disponibilità runtime della credenziale legacy usata dalla Edge. Se disabilitata, sospendere e collaudare separatamente la migrazione ai nuovi secret |

Netlify richiede configurazione nel contesto effettivamente usato dal deploy. Impostare variabili sul singolo progetto per impedire eredità tra sito privato e produzione. Applicare le modifiche con un nuovo deploy e verificare il comportamento del suo URL immutabile prima di pubblicarlo. Nessun segreto sotto prefisso `VITE_`. Controllare che `verify_jwt=false` sia applicato solo a `create-booking`. L'handler autentica con `x-booking-secret` prima di leggere il corpo. Lasciare invariati i meccanismi Auth di produzione. [Variabili Netlify](https://docs.netlify.com/build/environment-variables/get-started/) · [Autorizzazione Supabase Edge](https://supabase.com/docs/guides/functions/auth-headers) · [Chiavi Supabase moderne](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys)

## Notifiche transazionali Resend

Tutte le email di prenotazione partono dalle Netlify Functions tramite l'API Resend. Supabase registra le richieste, convalida Turnstile e applica le autorizzazioni e le transizioni. Le Edge Functions non spediscono email.

- Il mittente di produzione usa il sottodominio verificato `notifiche.studiomartello.eu`. Impostare `BOOKING_REPLY_TO_EMAIL` e `BOOKING_NOTIFICATION_EMAIL` alla casella dello studio concordata.
- `BOOKING_CUSTOMER_EMAIL_MODE` controlla la ricevuta della richiesta al cliente e l'email dopo la conferma. La conferma ordinaria comunica l'approvazione. Dopo una proposta accettata, la conferma manuale comunica l'orario alternativo definitivo.
- La notifica allo studio e l'invio della proposta conservano i rispettivi modi `BOOKING_NOTIFICATION_EMAIL_MODE` e `BOOKING_PROPOSAL_EMAIL_MODE`. In modalità `test` utilizzare esclusivamente gli indirizzi del simulatore Resend. Per le ricevute e le conferme di test impostare `BOOKING_CUSTOMER_TEST_EMAIL`.
- Prima dell'attivazione, collaudare un invio isolato verso la casella controllata concordata. Usare dati sintetici per verificare ricezione, notifica allo studio, approvazione, proposta e conferma definitiva. Registrare separatamente lo stato Delivered e la presenza in casella.
- La decisione del gestionale viene registrata prima dell'invio. Un errore email non annulla la prenotazione. Il gestionale avvisa lo studio quando l'invio della conferma non è verificato.

## Preproduzione privata a costo zero

1. Usare un progetto Netlify distinto su un team con piano Free a crediti, impostato **Private** e accessibile ad Antonio come Team Owner. Scegliere un hostname stabile `*.netlify.app` solo per questo sito. Il Free a crediti documenta 300 crediti/mese con limite rigido. Verificare visibilità e saldo nel pannello. Riservare circa 60 crediti considerando tre pubblicazioni da 15 crediti e margine per richieste e funzioni. I team legacy possono avere condizioni diverse. Controllare in una finestra anonima home, URL del deploy, `/admin`, `/api/get-availability` e `/.netlify/functions/create-booking`: l'accesso deve essere bloccato dalla protezione Netlify prima di abilitare il modulo privato. [Visibilità Netlify](https://docs.netlify.com/manage/security/secure-access-to-sites/project-visibility/) · [Crediti Netlify](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/)
2. Creare un progetto Supabase Free separato solo se uno dei due slot gratuiti è disponibile. Il piano include 500.000 invocazioni Edge. Usare database vuoto, tre sole tabelle di test e account sintetici creati con conferma amministrativa della password, senza inviti e reset via email. Evitare Branching a pagamento, backup restaurati dalla produzione, SMTP o webhook esterni. Verificare la versione e le dipendenze Auth con il preflight del pacchetto di staging. [Limiti Supabase Free](https://supabase.com/docs/guides/platform/billing-on-supabase)
3. Creare un widget Turnstile Free dedicato con l'hostname privato Netlify come unico hostname. Usare widget e secret reali di preproduzione. Le chiavi dummy restituiscono `example.com` e vengono rifiutate dal server. Limiti documentati: 20 widget gratuiti, fino a 10 host ciascuno. [Turnstile Free](https://developers.cloudflare.com/turnstile/plans/) · [Comportamento delle chiavi di test](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)
4. Usare una chiave Resend distinta, con solo invio e dominio verificato già disponibile. Usare indirizzi simulati `delivered@resend.dev` o con etichetta, previsti nella documentazione. Le due modalità `test` rifiutano gli altri destinatari. Usare al massimo dieci richieste al simulatore. Il piano Free documenta 3.000 invii/mese e 100/giorno. Le richieste simulate contano nel limite. Se il mittente di prova è respinto e manca un mittente già idoneo, fermarsi senza acquistare un dominio. Aprire i link dalla vista email di prova privata in Resend. Evitare inoltri e annotazione di token nel verbale. [Prezzi Resend](https://resend.com/pricing) · [Simulatore Resend](https://resend.com/docs/dashboard/emails/send-test-emails) · [Recupero email di prova](https://resend.com/docs/api-reference/emails/retrieve-email)
5. Aprire il SQL Editor del solo progetto sintetico e seguire la [procedura di inizializzazione dello staging](../staging/README.md). Il file di inizializzazione incorpora la baseline e le candidate 01–04 in una sola transazione. Eseguire preflight e postflight nell'ordine documentato.
6. Configurare Edge e Netlify prima con flag ed email disabilitati. Distribuire soltanto Edge `create-booking` tramite `node_modules/.bin/supabase functions deploy create-booking --remote="$FULVIO_STAGE_REF" --no-verify-jwt` e verificare manualmente il target mostrato. Pubblicare al solo sito privato con `node_modules/.bin/netlify deploy --site "$FULVIO_STAGE_SITE_ID" --context production --prod`. Verificare da anonimo la protezione e da titolare il funzionamento con POST disabilitata. Solo a quel punto usare i due flag `true` e i due modi `test` nel sito privato e pubblicare una nuova revisione di prova. Ripristinare i flag privati a `false` dopo il collaudo.

## Verbale di collaudo hosted

Annotare commit, deploy, ref mascherato, orario, stato HTTP previsto e osservato e risultato. Nessuna password, risposta completa Auth, token o dato reale. Usare tre account sintetici, admin, cliente e secondo utente senza ruolo. Le notifiche devono restare sul simulatore.

| Prova | Criterio di superamento |
| --- | --- |
| Gate e isolamento | Un anonimo resta fuori dal sito privato e dalle Functions. Con flag server `false` il titolare riceve `503` sulla POST diretta, senza scrittura o notifica. Edge senza segreto risponde `401` |
| Browser → Netlify → Edge → Turnstile | Widget reale sul solo hostname di prova. Invio valido restituisce `201` e riga `pending`. Token mancante, non valido, duplicato o hostname diverso non generano righe o notifiche |
| Modalità e disponibilità | Video 30 minuti, studio e azienda 60. Fasce 09:00–13:00 e 14:30–18:30, esclusi weekend. Visita aziendale con i due buffer originali. Solo la conferma occupa lo slot |
| Notifica iniziale | Una richiesta valida produce una notifica sul simulatore, con identificativo sintetico coerente. Se la notifica fallisce, la richiesta già registrata rimane `pending` |
| Ruoli e sessioni | Non admin non legge o modifica le righe. Admin legge e può decidere. Seguire la prova locale dei JWT scaduto e revocato senza esportare token dal browser. Verificare il nuovo login admin dopo la candidate 03 |
| Proposta | Creare bozza, inviare manualmente, trovare la notifica su Resend, aprire il link senza registrare una decisione. Accettazione e rifiuto su richieste distinte. Dopo l'accettazione lo stato rimane `pending` |
| Conferma manuale | Admin conferma l'alternativa accettata. Slot e disponibilità si aggiornano. Conferma concorrente sullo stesso slot produce un solo esito positivo e un conflitto dal database |
| Errori invio | Distinguere rifiuto dell'API Resend da evento di recapito successivo. Un rifiuto certo dell'API lascia la bozza. Per timeout e risposta ambigua usare il mock locale già predisposto e verificare `sending` senza reinvio automatico |

Sospendere al primo accesso fuori perimetro, notifica verso un destinatario reale, riga inattesa, test di autorizzazione fallito o quota insufficiente. In caso di proposta `sending`, confrontare l'orario e l'esito registrato in Resend. Conservare lo stato e richiedere intervento autorizzato se il risultato è incerto. Nessun reinvio finché il provider non dà evidenza di mancata accettazione.

## Ordine esatto per la produzione, dopo autorizzazione

1. Completare e firmare il verbale di preproduzione. Registrare gli artefatti precedenti, verificare che le impostazioni di produzione abbiano entrambi i flag a `false` e i modi email a `disabled`. Predisporre il draft Netlify di attesa con `node_modules/.bin/netlify deploy --site "$FULVIO_PROD_SITE_ID" --context production`, senza renderlo pubblico. Verificare ID progetto, funzionamento del build e quattro Functions. Tenere pronto il draft con POST disabilitata per arresto operativo.
2. Eseguire il preflight di sola lettura dalla sessione autorizzata di Antonio. Verificare le quattro firme con hash delle candidate e il guard UPDATE con hash baseline `a30b9f63cdc283809500b565a7ddb97e`. Archiviare definizioni e ACL per poter annullare. Se il deploy già in esercizio permette POST pubbliche o invii, mettere in pausa l'operatività admin nella finestra concordata, pubblicare il draft di attesa e verificare il blocco prima di applicare SQL. Nessuna applicazione con invii `sending` aperti.
3. Generare la transazione e incollarla una sola volta nel SQL Editor del ref di produzione già verificato. Le candidate 01 e 02 bloccano nuove transizioni non valide, la 03 rende la sessione attiva requisito della RLS e la 04 dipende dalla funzione creata dalla 03. Sono operazioni di catalogo e non riscrivono prenotazioni. Usare il limite lock di 5 secondi, annullare e indagare se scatta.

```sh
fulvio_sql_dir=$(mktemp -d)
{
  printf "BEGIN;\nSET LOCAL lock_timeout = '5s';\nSET LOCAL statement_timeout = '60s';\n"
  cat docs/database/proposals/01_proposal-null-guards.sql \
      docs/database/proposals/02_pending-inserts.sql \
      docs/database/proposals/03_active-admin-session.sql \
      docs/database/proposals/04_confirm-accepted-proposal.sql
  printf "\nNOTIFY pgrst, 'reload schema';\nCOMMIT;\n"
} > "$fulvio_sql_dir/booking-apply.sql"
```

4. Ripetere il preflight per verificare oggetti, grant e schema. Distribuire solo `create-booking` con `node_modules/.bin/supabase functions deploy create-booking --remote="$FULVIO_PROD_REF" --no-verify-jwt`, confermando manualmente il target. Controllare il rifiuto senza segreto. Fermarsi su un fallimento del bundle Edge, rifiuto errato di Auth, modifica inattesa ai grant o ref discordante.
5. Pubblicare dal pannello Netlify il draft di attesa già verificato, se non è stato pubblicato al passo 2. Con invio pubblico e notifiche ancora disabilitati, verificare sito, disponibilità senza dati cliente, login/admin e `503` sulla POST diretta. Nessuna prenotazione sintetica su produzione durante questa verifica. Conservare l'ID del deploy di attesa. Il controllo HTTP di chiusura è `curl -sS -o /dev/null -w '%{http_code}\n' -X POST -H 'Content-Type: application/json' --data '{}' "$FULVIO_PROD_ORIGIN/.netlify/functions/create-booking"`, con esito esatto `503`.
6. Solo con secondo via libera, in una finestra presidiata, configurare mittente e destinatario reali approvati, modalità email concordate e i due flag a `true`. Creare e verificare un nuovo deploy prima di pubblicarlo. Controllare grafici di errori e notifiche senza diffondere dati e fermarsi al primo esito incoerente. Se l'autorizzazione alle email reali o all'apertura manca, lasciare il deploy di attesa pubblicato.

## Arresto e rollback

- **Arresto immediato:** ripubblicare il deploy di attesa verificato con entrambi i flag a `false` e modi email `disabled`. Da URL pubblico controllare `503` sulla POST e assenza di nuove scritture. Se una ripubblicazione non riprende gli env attesi, creare il deploy disabilitato e verificarlo prima di riaprire. Non tornare a una versione che non blocca la POST senza prima avere un blocco equivalente.
- **Rollback Edge:** con invio già fermato, ridistribuire l'esatta versione Edge annotata nel preflight e le relative impostazioni. Verificare il rifiuto senza segreto.
- **Rollback SQL:** necessario solo se il problema riguarda il database e dopo autorizzazione. Ritirare il client che dipende dalla RPC nuova prima di rimuoverla. Confermare che i nuovi nomi appartengano alle candidate, comparare il guard UPDATE con la copia revisionata e preservare tutte le righe, gli esiti e i token. Nella stessa transazione applicare [booking-rollback.sql](booking-rollback.sql), poi appendere le definizioni revisionate delle RPC dallo snapshot acquisito nel preflight, quindi `NOTIFY pgrst, 'reload schema'` e `COMMIT`. Usare il file del repository come sorgente solo se le definizioni archiviate coincidono. La prova locale ha confrontato corpo, owner e ACL delle funzioni, policy e trigger prima e dopo. Se sfugge una precondizione, annullare e mantenere il gate chiuso.
- **Esito incerto e dati:** nessun replay di email, nessun ripristino totale di database e nessuna eliminazione di prenotazioni. Registrare i controlli di sicurezza disattivati dal rollback, ripetere il collaudo in ambiente privato e ottenere nuova autorizzazione per riaprire.
