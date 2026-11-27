# Avanzamento dello staging

## Risultati hosted effettivi

Repository iniziale al commit 627fc58c5430bba7b8d50c0ec5f697c2030fdd99, branch feature/sistema-prenotazioni. Guida italiana destinata a Fulvio salvata nel commit df0e70454c59784bbeff71a5a98e45a3feb89279.

Il progetto Supabase studio-martello-staging, ref vyzestfbjiuafvkbzpmr, ha superato il preflight con ruolo postgres e server_version_num 170012. Dopo l'autorizzazione esplicita alle operazioni SQL con conferma CLI sono stati eseguiti 02_initialize.sql e 03_postflight.sql senza errori. Il postflight eseguito in una richiesta separata conferma la persistenza del catalogo dopo il commit.

Risultato osservato STAGING_POSTFLIGHT_OK, con 3 tabelle, 35 colonne, 18 vincoli, 7 indici, 3 policy RLS e 2 trigger. Il postflight include verifiche su owner, RLS, grant effettivi per colonna e funzioni. Nessuna fixture creata.

Dopo conferma specifica dei deploy staging, configurato un nuovo segreto interno dedicato, salvato fuori dal repository nella directory runtime privata. Distribuita esclusivamente create-booking sul ref staging. La POST senza segreto interno ha restituito 401. Il secret Turnstile resta da configurare, quindi il percorso di creazione valido non è ancora collaudato.

Creato il sito Netlify studio-martello-staging, ID 70dcf0c4-2fd6-4f2d-9cc8-a9eb679aa221, privo di collegamento Git. Protezione SSO true con contesto all verificata via API. Configurate esclusivamente le chiavi Supabase del progetto staging, flag server e browser false, entrambe le modalità email disabled. Il piano Free ha rifiutato gli scope selettivi delle variabili; gli scope completi standard sono stati accettati senza upgrade.

URL stabile https://studio-martello-staging.netlify.app
Deploy 6b0965aafe273925e39de675, stato ready.
URL immutabile https://6b0965aafe273925e39de675--studio-martello-staging.netlify.app
Il checkout distribuito corrisponde a fdb2650713a305557d2f484efeb25a7cded63e44, con codice applicativo di 627fc58 e successive sole aggiunte documentali.

Otto controlli anonimi hanno restituito 401, verificando home, /admin, /api/get-availability e POST /.netlify/functions/create-booking su URL stabile e immutabile. Build Vite e packaging Netlify riusciti durante il deploy.

L'account Netlify antoniopuca-work riporta 300 crediti inclusi e 0 utilizzati anche nell'ultima lettura. La contabilizzazione può aggiornarsi successivamente. Capacità di extra a consumo disattivata. Nessun upgrade o addebito aggiuntivo attivato.

## Accessi e blocchi residui

Le revisioni automatiche avevano inizialmente respinto operazioni remote e deploy richiamando i precedenti divieti. Antonio ha confermato separatamente entrambe le operazioni sul solo staging; le operazioni descritte sopra sono state quindi autorizzate e completate.

Cloudflare e Resend non hanno ancora credenziali API dedicate disponibili. Questa sessione non espone un'interfaccia browser autenticata controllabile. È stato predisposto un modello vuoto di credenziali in una cartella 700 fuori dal repository, con file 600. Sono stati comunicati ad Antonio percorso e campi necessari.

Restano widget Turnstile dedicato, mittente e chiave Resend di prova, autenticazione browser alla protezione Netlify e collaudo completo delle integrazioni. Nessun test hosted del flusso completo viene dichiarato superato. I 21 test API e i quattro scenari di proposta documentati nelle sessioni precedenti erano eseguiti sul database locale.

## Stato

NON PRONTO. La pubblicazione del sito di staging protetto con prenotazioni disabilitate è verificata. Il sistema pubblico richiede ancora il collaudo hosted e un'autorizzazione specifica alla produzione.

Nessuna modifica alla produzione, nessuna email inviata, nessun push o merge. I quattro file non tracciati preesistenti sono preservati. La visita aziendale conserva 90 minuti prima, 60 di visita e 90 dopo. Serve conferma commerciale di Fulvio prima dell'apertura.

## Prove hosted successive al commit d44e79b

Antonio ha indicato l'account Cloudflare 603b0123ff75d5d2565458a5ff520b25 e dichiarato esposto il token fulvio-staging-turnstile. Il token non è stato usato. La revoca richiede la sessione autenticata del titolare. Il modello privato fuori dal repository ora comprende l'Account ID e una conferma di avvenuta revoca/sostituzione, inizialmente false. Cloudflare e Resend rimangono in attesa delle nuove credenziali dedicate.

Sono state eseguite 15 verifiche realmente hosted con due account creati con conferma amministrativa e tre prenotazioni sintetiche. Nessun invito o reset via email. Passati logout, validità temporale residua del JWT revocato, RLS anon/non admin/revocato, lettura admin, autoattribuzione del ruolo negata, grant per colonna, creazione pending delle tre modalità con durata corretta, conferma non admin negata, concorrenza, sostituzione dell'approvatore falsificato, immutabilità, rifiuto manuale e INSERT privilegiato definitivo negato.

Le credenziali delle fixture sono conservate in una directory temporanea privata fuori da Git. I runner hosted hanno una destinazione fissa e verificano il ref presente nelle chiavi legacy prima di eseguire richieste. Le suite SQL e API loopback preesistenti restano separate e invariate.

Configurazione provider e sequenza del collaudo sono raccolte in staging-provider-setup.md. La guida Fulvio resta in guida-fulvio.md. Il collaudo completo del sito SSO, di Turnstile e delle email richiede gli accessi mancanti. Stato NON PRONTO.

Ulteriori 9 verifiche delle RPC proposta sono passate sullo stesso staging: preparazione priva di bozza negata, preparazione valida, doppia preparazione negata, token malformato negato, risposta prima dell'invio negata, completamento sintetico dell'invio, accettazione, stato ancora pending e riutilizzo negato. Totale della sessione 24 verifiche hosted superate. La simulazione dell'esito provider avviene solo nel database e non è un test del provider Resend.

Non sono stati rieseguiti o dichiarati superati in questa sessione JWT scaduto hosted, token proposta scaduto hosted, browser SSO, widget reale, recapito o errori del provider reale. Le fixture di questa sessione rimangono nello staging sintetico.
