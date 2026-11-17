# Sito Fulvio — preparazione del collaudo di rilascio

Sessione preparata il 16 novembre 2026; recuperata e verificata il 17 novembre 2026. Branch feature/sistema-prenotazioni, HEAD 27c5a88; main invariato a d54084a. Nessun commit, push, merge, deploy, installazione o modifica remota.

## Cambiamenti locali

1. Corretto il falso fallimento del test di autoattribuzione: nessun DELETE su admin_users. Dopo il rifiuto si verifica la membership con SELECT; se il test rileva una possibile elevazione, ferma i casi successivi e richiede di ricreare il solo ambiente sintetico.
2. Aggiunti 11 test dell'harness: rifiuti 401/403 senza pulizie privilegiate, inserimento erroneamente consentito, membership alterata e connessioni SQL non autorizzate. Sono mock/test di codice locale, non prove di RLS.
3. Estesa da 9 a 21 casi la suite API isolata: RPC riservate per anon/non admin, colonne fuori contratto, approvatore falsificato, rifiuto e immutabilità degli esiti, JWT scaduto distinto da revocato ancora valido. La fixture amministrativa viene verificata positivamente prima dei test.
4. Salvato lo snapshot delle cinque funzioni reali già fornite dal proprietario. Non costituisce una baseline completa e non contiene dati applicativi o credenziali.
5. Preparate due candidate SQL separate sotto docs/database/proposals: confronti IS DISTINCT FROM nelle tre RPC; BEFORE INSERT che impone pending senza approvazione, con create_booking_request che esplicita NULL nei campi approvazione. Nessuna candidate è nelle migrazioni automatiche. Preflight su firma/corpo e collisioni impedisce sostituzioni silenziose.
6. Preparato runner PostgreSQL locale con destinazione loopback letterale, abilitazione separata e credenziali passate tramite ambiente, senza argomenti shell o output contenenti connessioni. Il test SQL include entrambe le candidate solo se --candidate, entro BEGIN/ROLLBACK, e usa solo dati sintetici.

Recuperati dalla copia temporanea 12 file: una suite modificata e 11 file nuovi. Tutti gli altri file del repository coincidono con gli hash rilevati prima dell’interruzione.

Durante la chiusura sono stati corretti i terminatori SQL mancanti negli export delle funzioni. Verificato staticamente che il delta delle tre RPC sia limitato ai confronti NULL e quello della creazione ai campi approvazione; nessuna compilazione PostgreSQL dichiarata.

La selezione per il commit è stata verificata su git archive HEAD con sovrapposizione dei soli 30 file proposti: 382 Vitest, 15 Deno, lint, controllo TypeScript Edge e build passati. Nessuna dipendenza da file esclusi.

Le modifiche precedenti della dashboard, dell'endpoint propose-booking, della precisione temporale e del test Turnstile sono preservate. I 12 file non tracciati originari sono confrontati tramite hash, senza eliminarli o sovrascriverli.

## Risultati e limiti

- Vitest: 382 test passati in 16 file (371 precedenti + 11 nuovi).
- Deno/Turnstile: 15 test passati; controllo TypeScript Edge create-booking passato con dipendenze già in cache.
- ESLint e build Vite in memoria: passati. Nessun file generato in dist; nessuna nuova dipendenza.
- Suite API isolata: 21 saltati intenzionalmente, 0 eseguiti contro il DB. Due casi richiedono esplicitamente fixture JWT revocata/scaduta.
- Test SQL: NON ESEGUITI, né baseline né candidate. I casi NULL e INSERT sono attese derivate dal SQL reale, non risultati ottenuti su PostgreSQL. Non considerare le candidate convalidate.
- Ambiente: nessun Docker/Podman/psql disponibile nel PATH, nessun servizio sulle porte loopback 54321/54322/5432. supabase status fallisce per assenza di engine, anche fuori dal sandbox; credenziali non mostrate. Non è stato avviato o installato alcun runtime.
- La documentazione precedente del 16 novembre resta una fotografia della fase precedente; per il collaudo corrente usare tests/security/README.md.

Il piano di selezione per Git è in docs/security-save-plan-2026-11-17.md. Nessun file è stato aggiunto allo staging.

Il controllo bundle riguarda le credenziali privilegiate disponibili nella configurazione locale, non lo stato di Netlify o deploy precedenti. Nessuna prova su clienti o prenotazioni reali.

## Permessi distruttivi

La ricerca nelle chiamate operative non trova DELETE, TRUNCATE o creazione di trigger; il solo DELETE presente era nel test ora corretto. Non è stata dedotta l'assenza di job esterni o retention. La matrice in docs/database/proposals/README.md distingue grant necessari, candidati alla riduzione e dipendenze da confermare.

Nessun REVOKE generico né ALTER ROLE preparato per esecuzione automatica. Eventuali revoche future saranno sui singoli oggetti applicativi, dopo verifica owner/ACL, job e compatibilità di tutte le RPC nel locale. Non modificare automaticamente supabase_admin.

## Revoca delle sessioni

Logout UI, scadenza exp e revoca server-side sono problemi distinti. La proposta conserva React, Netlify e Supabase: helper booleano ristretto per membership + session_id attiva, policy bookings basate sullo stesso controllo e verifica coerente negli endpoint che usano service_role. Non esporre auth.sessions al client. La forma esatta dell'helper e le dipendenze Auth devono essere verificate in isolamento prima di proporne una migrazione applicabile.

Ridurre TTL attenua la finestra ma non risolve il requisito di revoca immediata; non sono proposte funzionalità Auth a pagamento. La revoca non annulla automaticamente una transazione già inviata.

## Blocchi prima del rilascio

P0:

- Baseline locale fedele ancora mancante: serve il DDL revisionato di tabelle, default, grant per colonna, policy e trigger; le sole funzioni non bastano. Non è stato inventato uno schema per produrre test verdi.
- Esecuzione reale delle regressioni SQL baseline/candidate e della suite API, senza skip essenziali.
- Approvazione manuale per INSERT privilegiati da proteggere e collaudare; attuale guard remoto solo UPDATE.
- Revoca immediata delle API amministrative da implementare/collaudare se resta il requisito concordato.

P1 prima di attivare le proposte: applicazione revisionata dei tre confronti NULL dopo il collaudo. Rimangono gli altri blocchi funzionali già censiti, senza nuove funzionalità in questa sessione.

Rinviabili rispetto al primo collaudo: riduzione dei grant non usati dopo verifica di compatibilità; pulizia dei default futuri e delle dipendenze esterne; refactoring strutturali non necessari.

## Prossimo intervento concreto

Predisporre un engine locale e una baseline esatta nella directory separata indicata in tests/security/README.md. Eseguire --baseline (attesi i fallimenti noti) e --candidate (atteso il pass con ROLLBACK), poi le 21 prove API con fixture sintetiche complete. Solo dopo proporre l'applicazione remota delle singole correzioni con nuova autorizzazione.
