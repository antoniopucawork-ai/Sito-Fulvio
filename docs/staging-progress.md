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
