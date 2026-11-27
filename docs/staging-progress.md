# Avanzamento dello staging

## Verificato in questa sessione

Repository iniziale al commit 627fc58c5430bba7b8d50c0ec5f697c2030fdd99, branch feature/sistema-prenotazioni. Guida italiana destinata a Fulvio salvata nel commit df0e70454c59784bbeff71a5a98e45a3feb89279.

Il progetto Supabase studio-martello-staging, ref vyzestfbjiuafvkbzpmr, ha superato il preflight con ruolo postgres e server_version_num 170012. Dopo l'autorizzazione esplicita alle operazioni SQL con conferma CLI sono stati eseguiti 02_initialize.sql e 03_postflight.sql. Entrambi conclusi senza errori. Il postflight eseguito in una richiesta separata conferma la persistenza del catalogo dopo il commit.

Risultato osservato STAGING_POSTFLIGHT_OK, con 3 tabelle, 35 colonne, 18 vincoli, 7 indici, 3 policy RLS e 2 trigger. Il postflight include verifiche su owner, RLS, grant effettivi per colonna e funzioni. Nessuna fixture creata.

La sessione Netlify salvata è valida. L'account antoniopuca-work riporta 300 crediti inclusi, 0 utilizzati, protezione SSO per sito e controllo della visibilità disponibili. Nessun sito o deploy di staging è stato creato nella sessione.

## Blocchi osservati

La revisione automatica ha respinto il comando che configura i nuovi segreti e distribuisce create-booking nello staging, richiamando il precedente divieto di deploy. È stata richiesta una conferma esplicita delle operazioni di deploy staging.

Cloudflare e Resend non hanno credenziali API dedicate disponibili. La sessione non espone un'interfaccia browser autenticata controllabile. È stato predisposto un modello vuoto di credenziali in una directory privata fuori dal repository. Il percorso e le modalità di compilazione sono stati comunicati ad Antonio.

## Stato

NON PRONTO. Il database hosted di staging è inizializzato e verificato. Le integrazioni hosted, il collaudo del sito privato e il deploy di attesa restano da completare. I risultati locali precedenti non costituiscono collaudo delle integrazioni hosted.

Nessuna operazione sulla produzione. Nessun invio email. Nessun push o merge. Nessuna quota a pagamento attivata. I flag di invio pubblico restano disabilitati. La visita aziendale conserva 90 minuti prima, 60 di visita e 90 dopo. Serve conferma commerciale di Fulvio prima dell'apertura.
