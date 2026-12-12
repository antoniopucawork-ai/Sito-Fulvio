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

## Collaudo finale del 1 dicembre 2026

**Esito staging superato. Produzione in attesa di autorizzazione.**

- Browser Safari autenticato alla protezione SSO Netlify. Codice applicativo di `143ff68`, deploy temporaneo `6b0e8db6685bc0b1ab8d7f6b`, progetto Supabase `vyzestfbjiuafvkbzpmr`. Le 24 verifiche hosted del 27 novembre non sono state rieseguite.
- Revocato e verificato assente il token Cloudflare esposto. Creato un token con il solo permesso Turnstile Edit sul singolo account, con scadenza a sette giorni. Il widget gestito è limitato a `studio-martello-staging.netlify.app`. Site key configurata su Netlify e secret configurato sulla Edge staging.
- Resend gratuito. Chiave dedicata Sending access, salvata nel file privato fuori da Git e configurata come segreto su Netlify staging. Revocata la prima chiave di staging che non era stata salvata. Il mittente `onboarding@resend.dev` ha accettato la prova sul simulatore.
- Tre richieste sintetiche A, B e C inviate dal modulo con token Turnstile reale e inizialmente salvate come `pending`. L'admin ha approvato A e rifiutato B dal gestionale. Gli stati `confirmed` e `rejected` sono stati verificati nel database.
- Per C il gestionale ha salvato una bozza e inviato la proposta per il 14 dicembre 2026 alle 09:00. Il link è stato aperto dall'email sintetica dopo il logout dall'admin. L'accettazione del cliente ha lasciato la richiesta `pending`. La successiva conferma manuale l'ha registrata alle 09:00 del 14 dicembre, azzerando i campi della proposta come previsto dalla RPC.
- Resend ha indicato `Delivered` per le tre notifiche di nuova richiesta e per la proposta, tutte dirette a indirizzi del simulatore. La consegna a caselle reali resta fuori dal collaudo di staging. Nessun dominio acquistato, upgrade o addebito aggiuntivo attivato. Netlify Free senza ricariche automatiche e senza metodo di pagamento.
- Ripubblicato il deploy di staging precedente `6b0965aafe273925e39de675`. Verificati entrambi i flag di prenotazione a `false`, entrambi i modi email a `disabled` e risposta HTTP `503` alla POST in Safari autenticato. Rimosso il ruolo admin sintetico, conservate le tre prenotazioni come evidenza. Nessuna modifica applicativa o di produzione.

### Checklist per la pubblicazione

- [ ] Ottenere conferma commerciale di Fulvio e autorizzazione esplicita di Antonio alla finestra di rilascio.
- [ ] Preparare widget e credenziali di produzione, mittente con dominio verificato e destinatari approvati. Confermare le quote e mantenere le email disabilitate sul deploy di attesa.
- [ ] Registrare commit e versioni correnti di Netlify ed Edge, salvare definizioni e privilegi SQL per il rollback, quindi eseguire il preflight di sola lettura.
- [ ] Applicare le candidate SQL e distribuire la Edge Function nell'ordine del [runbook di rilascio](database/proposals/booking-release.md#ordine-esatto-per-la-produzione-dopo-autorizzazione). Verificare sito, amministrazione e POST `503` con il deploy di attesa.
- [ ] Ottenere il via libera all'apertura e alle email reali. Attivare i due flag nel deploy verificato e presidiare il primo invio.
- [ ] In caso di problemi, ripubblicare il deploy di attesa, verificare la POST `503` e lasciare gli invii disattivati. Se necessario, ripristinare la versione Edge registrata. Per un problema SQL, preservare le prenotazioni e usare lo snapshot e la transazione previsti nel [runbook di rollback](database/proposals/booking-release.md#arresto-e-rollback).

## Checkpoint di produzione del 1 dicembre 2026

**Preflight di sola lettura concluso. Rilascio sospeso.** Antonio ha ricevuto il preflight e non ha autorizzato modifiche alla produzione.

- Sito pubblico `dottor-fulvio.netlify.app`, deploy Netlify `6ad4fc6eda1379029efb54a5` da `main` al commit `d54084a2`. Supabase produzione `iosreogavtpslzkcmubm`, Edge `create-booking` v3. Le impronte SQL corrispondono alla baseline e l'inventario non ha rilevato anomalie bloccanti. Le candidate 01–04 restano da applicare dopo autorizzazione.
- Resend senza un dominio mittente nel workspace verificato. Attendere la conferma di Fulvio su un dominio già disponibile e sull'accesso al DNS per SPF e DKIM.
- Il widget Turnstile per l'hostname pubblico esiste. Al rilascio collegarlo e completare le variabili Netlify ed Edge, verificando la corrispondenza del segreto interno.
- Riprendere dal [runbook di rilascio](database/proposals/booking-release.md#ordine-esatto-per-la-produzione-dopo-autorizzazione) dopo la conferma sul dominio e le autorizzazioni. Archiviare gli artefatti di rollback e predisporre il deploy di attesa prima delle modifiche. I collaudi già conclusi restano validi in assenza di regressioni o modifiche pertinenti.

## Consegna del 10 dicembre 2026

Produzione attiva su https://www.studiomartello.eu, deploy 6b1a6c6f567c55567cfb45ee. SQL 01–04 applicate con autorizzazione. Richiesta sintetica #13 registrata con Turnstile reale, notifica a Fulvio Delivered. Proposta alternativa al simulatore Delivered, accettata dal cliente e confermata dal gestionale al 31 dicembre alle 09:00. Richiesta sintetica #12 rifiutata. Corretto il percorso della risposta cliente verso la Function diretta. La Edge usa solo il segreto nuovo BOOKING_INTERNAL_SECRET_NEXT, uguale al BOOKING_INTERNAL_SECRET Netlify. Vecchio segreto Edge rimosso e token Cloudflare temporaneo revocato. Rollback operativo al deploy di attesa 6b1a64db17c2baf2a9f70698, con invii chiusi. Conferma e rifiuto aggiornano gli stati nel gestionale; le email implementate coprono nuova richiesta e proposta alternativa. Nessun dato reale modificato.

## Verifica di produzione dell'11 dicembre 2026

- Netlify conferma il deploy pubblico del 10 dicembre. Il frontend servito su home, prenotazioni e gestionale coincide con la build di `24efcdb` con le variabili pubbliche di produzione. In copia isolata sono passati 399 test, lint e build. Il branch `main`, collegato al deploy automatico, è ancora precedente al commit di rilascio.
- HTTPS verificato sull'apex e su www. Il redirect 301 a www conserva percorso e query. I record MX e SPF OVHcloud coincidono con il backup. Sul sottodominio `notifiche.studiomartello.eu` risultano pubblicati il TXT DKIM e i due CNAME Resend Forge, incluso quello del Return-Path.
- Le prenotazioni e le notifiche sono attive. L'endpoint di disponibilità restituisce HTTP 200 e JSON. La Edge di prenotazione è attiva. Le candidate 01–04 sono documentate come applicate il 10 dicembre e sono riscontrabili negli oggetti di catalogo, fuori dal registro delle migrazioni automatiche. RLS attiva sulle tre tabelle delle prenotazioni. Le policy del gestionale richiedono una sessione amministrativa attiva. Le RPC controllate non concedono esecuzione ad `anon`.
- Supabase registra un solo amministratore, con account confermato e uno storico di accesso. Il collaudo del 10 dicembre documenta Turnstile reale, una nuova richiesta, il rifiuto, una proposta consegnata al simulatore Resend, l'accettazione del cliente e la conferma manuale. Resend aveva segnato come consegnata anche la notifica di nuova richiesta allo studio. La consegna della proposta a una casella cliente reale resta da verificare. Conferma e rifiuto aggiornano il gestionale.
- Con autorizzazione esplicita, rimosse esclusivamente le due richieste sintetiche documentate e il token associato dopo un backup selettivo locale protetto. Supabase conferma zero righe residue per gli identificativi di prova. L'API di disponibilità restituisce nuovamente lo slot in studio del 31 dicembre alle 09:00.
- Il deploy di attesa documentato sopra risponde 200 sulla home e 503 sulla POST di prenotazione. Gli artefatti DNS, Edge e SQL sono conservati nel checkpoint privato.

### Consegna del gestionale a Fulvio

Fulvio ha scelto personalmente la password per l'account dello studio e ha effettuato il primo accesso al gestionale. Supabase ha confermato una sessione amministrativa attiva. Con autorizzazione esplicita, il ruolo amministratore di Antonio è stato rimosso dopo averne salvato l'assegnazione nel backup privato. Verificato che Fulvio è l'unico amministratore del gestionale e che l'account di Antonio è ancora registrato.

### Collaudo della conferma da iCloud

La prova in produzione ha confermato soltanto la richiesta sintetica #16. Il gestionale ha segnalato che l'invio non era verificato. Il deploy precedente è stato ripristinato e l'API di disponibilità risponde 200. La modalità di conferma automatica è disattivata e il nuovo segreto resta protetto. L'esito di recapito è in attesa di verifica nella casella dello studio. La diagnostica locale distingue configurazione incompleta, codice SMTP e rifiuto del destinatario, senza registrare credenziali, indirizzi o testo delle email.

La verifica SMTP successiva ha raggiunto iCloud dalla funzione Netlify e ha ottenuto `EAUTH 535` durante l'autenticazione. La verifica non ha inviato messaggi. Il deploy diagnostico temporaneo è stato ritirato e l'API di disponibilità risponde 200 sul deploy precedente. Per riaprire il collaudo, sostituire il segreto con una password per app creata dall'account Apple che gestisce la casella dello studio.

### Ripristino delle notifiche via Resend

- Nel deploy pubblico originario la richiesta inviava soltanto la notifica allo studio. La conferma ordinaria e quella di una proposta accettata aggiornavano Supabase senza invocare un servizio email. L'invio della proposta era già presente. La Edge registra i dati e verifica Turnstile, mentre gli invii sono responsabilità delle Netlify Functions.
- Implementate la ricevuta al cliente e la notifica di conferma via Resend. Il mittente è `prenotazioni@notifiche.studiomartello.eu`, sul sottodominio verificato. Il Reply-To è configurato in Netlify. Rimosso il trasporto SMTP iCloud dal codice. I flussi di autorizzazione e le regole del database restano quelli esistenti.
- La prova isolata a `fulviomartello.cdl@icloud.com` è stata accettata dall'API Resend ma ha avuto stato Bounced con motivo Recipient not found. L'indirizzo alternativo `studiomartello.cdl@icloud.com` è stato confermato da Antonio come casella dello studio e di collaudo.
- Verificati HTTPS, redirect 301 dell'apex su www con il percorso prenotazioni e pagina pubblica HTTP 200. Presenti i record di autenticazione del sottodominio Resend su OVHcloud. Nessun aggiornamento DNS.
- Superati 408 test, lint e build in copia isolata. La prova isolata sulla casella confermata e il collaudo end-to-end con verifica in casella sono ancora da registrare.

#### Esito del rilascio Resend

- La prova isolata verso la casella confermata `studiomartello.cdl@icloud.com` risulta Delivered. Riferimento Resend `01a26679-a659-7d70-8e5a-e4b0280186ae`. I deploy delle prove isolate sono stati ritirati dal dominio pubblico.
- Deploy pubblico Resend `6b1c48abf61dc37c91cc7a0c`, da codice locale `06e6192`. Ripristino disponibile al deploy precedente `6b1a6c6f567c55567cfb45ee`. Su Netlify i modi cliente, notifica allo studio e proposta sono `live`. Il mittente è `prenotazioni@notifiche.studiomartello.eu`. Reply-To e notifica allo studio usano la casella confermata. La chiave Resend resta protetta e le variabili del tentativo SMTP sono state rimosse da Netlify.
- #17 creata dal modulo pubblico con Turnstile, registrata in attesa, approvata nel gestionale e confermata l'11 gennaio 2027 alle 11:00. Ricevuta cliente, notifica allo studio e conferma risultano Delivered.
- #18 creata dal modulo pubblico con Turnstile. Ricevuta cliente e notifica allo studio risultano Delivered. Inviata e consegnata la proposta per il 13 gennaio 2027 alle 11:00. L'accettazione dal collegamento sintetico ha lasciato la richiesta in attesa, poi la conferma manuale ha registrato il nuovo orario e prodotto la settima email E2E, anch'essa Delivered.
- Nel messaggio definitivo è confermato il Reply-To e il testo riporta il 13 gennaio alle 11:00. La conferma richiede una sessione amministrativa e restituisce 401 senza sessione. Disponibilità e pagina pubblica rispondono 200, HTTPS è valido e l'apex reindirizza a www conservando il percorso.
- In attesa della conferma di presenza nella casella di prova e dell'autorizzazione alla pulizia. Preparato backup locale protetto delle sole richieste sintetiche #16–#18 e del token associato. Il sorgente di rilascio è nel branch locale. Il ramo remoto `main` collegato a Netlify è ancora precedente al rilascio manuale.

## Stabilizzazione del 12 dicembre 2026

Il deploy pubblico è ancora `6b1c48abf61dc37c91cc7a0c`. Il codice applicativo e delle Functions nel checkout `600efe4` coincide con la copia usata per pubblicare il rilascio Resend `06e6192`. Antonio riferisce che Fulvio ha confermato e documentato tramite otto screenshot la ricezione di tutte le email di collaudo. Gli screenshot non sono allegati a questo checkout, quindi la ricezione è registrata come attestazione fornita da Antonio, distinta dalle evidenze Delivered già registrate.

### Verifiche svolte

- GitHub conferma `main=d54084a2` e `feature/sistema-prenotazioni=24efcdba`. Il branch locale include otto commit successivi. Il confronto complessivo con main comprende 40 commit e 123 file. Le correzioni rispetto al branch remoto riguardano 13 file. Main è antenato del candidato e consente un'integrazione fast-forward.
- Backup completo Git verificato, metadati Netlify, elenco dei commit e confronto file conservati nel checkpoint privato di stabilizzazione del 12 dicembre. Nessun valore segreto è incluso nel verbale.
- HTTPS valido, redirect HTTP a HTTPS e apex a www, pagina prenotazioni HTTP 200. Record MX OVHcloud presenti. Supabase espone la Edge create-booking v11. Il collaudo con Turnstile reale dell'11 dicembre resta l'evidenza del percorso completo. Il controllo server confronta il nome host restituito da Turnstile con quello configurato.
- RLS attiva su bookings, admin_users e booking_proposal_tokens. È presente un solo amministratore, Fulvio, con account confermato. Nessun invio proposta è in stato sending. Le Functions amministrative e la Edge rifiutano le richieste prive di autorizzazione con HTTP 401. Una prenotazione vuota riceve HTTP 400.
- I token sintetici precedenti risultano già consumati oppure assenti. Nessun token ancora utilizzabile per gli identificativi 12, 13, 16, 17 e 18. Il token della richiesta 18 è già usato e non richiede un'ulteriore revoca.
- 408 test superati, lint e build superati in copia isolata. La scansione dei file tracciati non ha rilevato chiavi private, token provider o JWT secondo le firme controllate. I quattro file locali non tracciati restano esclusi dalla consegna.
- L'audit delle dipendenze di produzione ha rilevato vulnerabilità in React Router 7.18.3. Preparato aggiornamento a 7.18.5 e relativa dipendenza transitiva. Dopo l'aggiornamento, audit produzione senza vulnerabilità note, 408 test, lint e build superati. L'aggiornamento non è ancora distribuito.

### Rilascio e collaudo manuale da autorizzare

1. Integrare il candidato verificato in main con fast-forward. Prima di attivare il deploy di produzione, ottenere la conferma di Antonio. Il deploy attuale resta il riferimento di ripristino.
2. Registrare commit e nuovo ID deploy. Verificare HTTPS, home, prenotazioni, login Fulvio, disponibilità e rifiuto delle chiamate amministrative anonime.
3. In diretta, Antonio invia una richiesta sintetica dalla pagina pubblica e controlla la ricevuta. Fulvio verifica la notifica nel gestionale e nella casella dello studio, approva e Antonio controlla la conferma. Una seconda richiesta esercita proposta, accettazione e conferma manuale dell'orario definitivo. Annotare Delivered e presenza in casella per gli invii nuovi.
4. Le richieste sintetiche pregresse 16–18 e il token sono conservati in un backup selettivo privato. La pulizia deve selezionare solo ID e marcatori sintetici verificati. Le prenotazioni reali restano fuori dalla selezione.

### Rollback

Ripubblicare il deploy Resend funzionante `6b1c48abf61dc37c91cc7a0c` e verificare dominio, disponibilità e gestione amministrativa. Il nuovo candidato non richiede migrazioni database o variazioni dei provider. Per sospendere l'invio delle richieste è disponibile il deploy di attesa già documentato, da verificare prima dell'uso. Non ripristinare il database completo.

## Pubblicazione autorizzata del 12 dicembre 2026

Antonio ha autorizzato esplicitamente la pubblicazione del candidato aa55c5b sul repository pubblico, il fast-forward di main e il deploy Netlify. Prima del push sono stati esaminati 41 commit e 278 blob distinti della cronologia da pubblicare. Nessuna corrispondenza alle firme di chiavi private, token provider, JWT e password per app. Gli indirizzi presenti sono contatti professionali, destinatari di collaudo concordati e fixture. Nessun backup privato è tracciato.

- GitHub main e feature sono stati portati ad aa55c5b731d51cea8d525e6a1c7158ad3b5014d3. Netlify ha compilato main e pubblicato il deploy 6b1d05c173e303d1f640a1f8, con commit_ref identico. Il deploy è ready e pubblicato.
- Il rollback 6b1c48abf61dc37c91cc7a0c è stato verificato ready prima del rilascio ed è conservato. Per ripristinarlo, scegliere quel deploy nel pannello Netlify e ripubblicarlo. Verificare poi dominio, disponibilità e gestione amministrativa. Il database non richiede rollback.
- Test automatici del candidato: 408 superati, lint e build superati, audit delle dipendenze di produzione senza vulnerabilità note. Il build Git di Netlify è terminato correttamente.
- Verifica post-deploy: home, servizi, sicurezza, formazione, servizi per privati, contatti, prenotazioni, admin e pagina proposta HTTP 200 con TLS valido. Verificati anche i titoli renderizzati delle pagine principali e il caricamento del modulo dopo l'aggiornamento React Router. Redirect apex a www con percorso e query conservati.
- La nuova richiesta sintetica #19 è stata inviata dal modulo pubblico con Turnstile reale e registrata. Resend mostra Delivered per ricevuta cliente 01a2695f-c063-7f3c-8931-6a898dba42b4 e notifica allo studio 01a2695f-c060-7a41-8017-6af78fd09f6c. Il recapito in casella di questi due nuovi messaggi è da confermare in diretta. La ricezione degli otto messaggi dell'11 dicembre è attestata da Antonio.
- Le Functions amministrative confirm-booking e propose-booking rifiutano gli anonimi con 401. Anche la Edge rifiuta una chiamata senza segreto. Fulvio è l'unico amministratore confermato. Nessuna proposta è in stato sending. Il nuovo accesso interattivo di Fulvio e le decisioni amministrative sul nuovo deploy restano nella prova manuale in diretta.
- Pulizia autorizzata completata sulle sole richieste sintetiche #16, #17, #18 e #19 e sul token associato. Backup selettivo locale protetto verificato prima della cancellazione. Contenuti confrontati con il backup dentro la transazione. Verificato che le altre prenotazioni non siano cambiate. Zero record e token residui per questi ID. Disponibilità delle 11:00 dell'11, 13 e 14 gennaio nuovamente presente.
- Nessun aggiornamento DNS, cambio provider o modifica grafica.

### Prova in diretta da registrare

Antonio apre /prenotazioni e invia una nuova richiesta sintetica alla casella concordata. Fulvio accede a /admin con il proprio account, verifica la richiesta e la notifica allo studio, approva e controlla la conferma in casella. Una seconda richiesta consente di ripetere proposta, accettazione e conferma manuale dell'orario definitivo. Registrare gli identificativi e gli esiti prima della pulizia successiva. Le verifiche automatiche sopra non sostituiscono questo verbale interattivo.

## Notifica allo studio della risposta alla proposta alternativa

Modifica preparata dopo il collaudo del 12 dicembre. L'handler di risposta invoca la notifica Resend solo dopo il successo della RPC respond_to_booking_proposal. La RPC esistente registra accepted o declined e consuma il token in transazione, conservando la prenotazione pending. La conferma definitiva resta manuale.

La notifica contiene nominativo, riferimento prenotazione, data e ora della specifica proposta, esito e link al gestionale. I dati provengono dal token già consumato e dalla prenotazione collegata. Usa BOOKING_NOTIFICATION_EMAIL_MODE, BOOKING_NOTIFICATION_EMAIL e la configurazione Resend esistente, incluso il Reply-To. Nessuna nuova variabile o modifica database è richiesta.

La RPC rifiuta i token usati o scaduti prima di qualsiasi invio. La chiave di idempotenza Resend identifica la singola risposta alla proposta. Il fallimento nella lettura dei dati o nell'invio viene registrato nei log senza esporre token o dati personali. Il cliente conserva la risposta positiva già registrata. Non sono previsti reinvii automatici: in caso di esito incerto occorre controllare Resend e i log prima di intervenire.

Verifiche locali: 418 test superati, inclusi 18 test dell'handler con accettazione, rifiuto, token usato, errori HTTP Resend, timeout e lettura dati fallita. Lint, build frontend e packaging Netlify Functions superati. Audit delle dipendenze di produzione senza vulnerabilità note. Pubblicazione e collaudo hosted della nuova notifica in attesa di autorizzazione. Il deploy pubblico resta 6b1d05c173e303d1f640a1f8.

### Tentativo di pubblicazione della notifica di risposta

Antonio ha autorizzato esplicitamente push, integrazione main e pubblicazione del commit cb939e5ed2337745035e566aa009917fe43d4914. La scansione delle due revisioni da pubblicare ha controllato 167 blob, senza corrispondenze alle firme di credenziali verificate. Il push atomico di feature e main è riuscito.

Il deploy automatico Netlify 6b1d09be69181ec71fbf2d1c è stato saltato con stato error, skipped=true e messaggio “Skipped due to account credit usage exceeded”. Nessun nuovo codice è stato pubblicato. Il sito pubblico conserva 6b1d05c173e303d1f640a1f8 dal commit aa55c5b. Prenotazioni HTTP 200 con TLS valido e disponibilità HTTP 200 verificate dopo il blocco.

Le verifiche locali della nuova notifica restano superate: 418 test, lint, build, packaging Functions e audit produzione senza vulnerabilità note. Il collaudo hosted di accettazione, rifiuto, registrazione Supabase e duplicati non è eseguito per questa modifica, perché il candidato non è ancora distribuito. Occorre ripristinare il credito disponibile dell'account Netlify tramite il titolare o attendere il rinnovo della quota, quindi rilanciare il build di main e verificare commit_ref=cb939e5. Non sono state modificate configurazioni, quote o piani e non sono stati creati nuovi dati di prova.
