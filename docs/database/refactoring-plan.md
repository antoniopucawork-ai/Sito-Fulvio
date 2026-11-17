# Piano progressivo di refactoring — non eseguito

Ogni intervento sul codice o sul database richiede una nuova autorizzazione. Questa fase crea soltanto documentazione. Nessun cambiamento alle regole delle prenotazioni e nessuna conferma automatica.

## Criticità e grado di certezza

| ID | Evidenza e percorso | Rischio | Proposta futura |
|---|---|---|---|
| S1 | UPDATE per colonna di bookings non verificato (U/N); BookingAdminPage.jsx:345–365 aggiorna direttamente via browser | Potenzialmente alto: RLS limita le righe, non dimostra restrizioni sulle colonne | Leggere ACL/privilegi effettivi e corpo del guard; definire accessi minimi solo dopo evidenza |
| S2 | Quattro RPC SECURITY DEFINER limitate ai ruoli verificati; owner/search_path/PUBLIC non acquisiti | Potenzialmente alto, non vulnerabilità dimostrata | Recuperare firme, corpi, ACL e dipendenze; verificare accessi reali |
| S3 | guard_booking_approval invoker eseguibile da anon/authenticated (U) | Da valutare; non prova di aggiramento | Confermare ritorno trigger e usi; valutare permessi superflui, senza revoche preventive |
| F1 | adminBookingUtils.js:128 senza buffer (L/A); DB protetto da vincolo viaggio (U) | Medio per incoerenza UI; non dimostrata doppia conferma DB | Allineare funzione pura e test alla regola esistente |
| F2 | propose-booking.mjs:471,615 non blocca sending e non confronta versione/stato proposta (L/A) | Alto potenziale di perdita di stato; eventuali guard DB da verificare | Recuperare contratto DB, poi rendere atomiche le transizioni |
| F3 | AdminDashboard.jsx:77,291; BookingDetailsModal.jsx:438; BookingAdminPage.jsx:345 | Alto funzionale: proposta valorizzata blocca approvazione, manca finalizzazione alternativa | Comando manuale distinto per confermare l'alternativa accettata |
| F4 | prepare/complete esistono sul DB (U) ma senza chiamanti locali; helper email senza chiamanti (L) | Alto per completezza flusso; non confondere schema con funzionalità integrata | Integrare il contratto reale con gestione esiti e retry |
| F5 | BookingPage.jsx:143 invio solo DEV; get-availability.mjs:333 non filtra passato | Medio/alto al rilascio | Conservare blocco fino alla verifica; allineare tempi e attivazione controllata |
| Q1 | eslint.config.js:10 non configura regole MJS; test DB e booking incompleti | Medio | Configurare controlli per runtime e aggiungere test di comportamento |
| Q2 | BookingAdminPage.jsx:233 legge senza paginazione e calcola statistiche sul risultato | Medio con crescita dati | Query per intervallo, elenco paginato, conteggi indipendenti |

Percorsi relativi alla radice del repository indicata nel README. Presenza di RLS e vincoli correttamente documentata: non proporre di crearli ex novo senza leggere ciò che esiste.

## P0 — Recupero e caratterizzazione

1. Eseguire la raccolta metadata di read-only-queries.md, iniziando da firme, ACL e privilegi UPDATE per colonna.
2. Recuperare DDL effettivo e dipendenze. Chiudere le lacune su owner/search_path, policy complete, trigger e token.
3. Preparare la baseline solo dallo stato reale, separata da correzioni. Gestire esplicitamente eventuale cronologia remota preesistente.
4. Con futura autorizzazione, ricostruire in ambiente isolato e caratterizzare comportamento corrente: RLS, approvazione manuale, vincoli, token e concorrenza.

Uscita: pacchetto SQL riproducibile senza segreti, inventario attendibile e risultati dei test critici. Nessuna esecuzione sul remoto esistente.

## P1 — Integrità dei flussi e correzioni circoscritte

Dipende dai contratti recuperati in P0; gli interventi indipendenti possono essere proposti separatamente.

- Allineare il controllo UI dei conflitti al buffer esistente; non modificare vincoli, durate, stati o fasce.
- Proteggere la modifica della bozza dallo stato sending e dalla concorrenza, usando meccanismi coerenti con le RPC effettive.
- Completare invio e risposta: integrare prepare/complete già presenti, pagina risposta, stati sending/sent/accepted/declined e recupero esiti incerti.
- Aggiungere finalizzazione manuale della proposta accettata, con applicazione del nuovo slot e controllo atomico dei conflitti. Non trasformare accepted in confirmed automaticamente.
- Definire idempotenza creazione e notifiche ritentabili in base alle garanzie reali del DB.
- Applicare eventuali correzioni di privilegi solo se motivate dai risultati, con test prima/dopo e migrazione distinta dalla baseline.
- Configurare lint Node/Deno e test dei flussi critici; poi verificare routing, packaging e attivazione per ambiente.

Uscita: ogni transizione ha un'autorità chiara, risultati di errore comprensibili e protezioni contro richieste concorrenti.

## P2 — Separazione delle responsabilità

- Estrarre accesso dati e comandi da BookingAdminPage.jsx (681 righe) in servizi/hook con contratti testabili; mantenere la UI di login separata dallo stato prenotazioni.
- Separare in propose-booking.mjs (699 righe) autenticazione, regole pure e orchestrazione I/O senza indebolire l'autorizzazione.
- Condividere durate/fasce/intervalli fra moduli dove possibile; mantenere validazioni ai diversi confini e vincoli DB come autorità finale.
- Riutilizzare bookingService per disponibilità delle proposte; eliminare trasporto duplicato, preservando abort e gestione errori.
- Introdurre paginazione, intervalli calendario e conteggi corretti; preservare minimizzazione dei dati.

Uscita: meno accoppiamento e divergenze, non semplicemente meno file o righe.

## P3 — Manutenzione e contenuti

- Consolidare formattazione/configurazione modalità fra AdminCalendar e adminBookingUtils quando i significati coincidono.
- Valutare CSS della dashboard per responsabilità dei componenti, senza frammentazione meccanica.
- Revisionare backup, archivio e placeholder solo dopo confronto: nessuna eliminazione autorizzata ora.
- Aggiornare documentazione operativa e informative ai servizi realmente attivati.
- Conservare separazione fra catalogo completo e percorsi editoriali; i 44 percorsi/destinazioni erano coerenti nell'audit precedente.

## Primo intervento tecnico consigliato

### Primo passo operativo: verificare UPDATE effettivo sulle colonne

Eseguire Q4/Q5 in sola lettura con successiva autorizzazione al recupero remoto, insieme al corpo del guard e alle policy. Produrre una matrice per ruolo/colonna e distinguere grant di tabella, grant di colonna, RLS e trigger. Non modificare permessi in base alla sola presenza di un grant.

Test successivi in ambiente isolato: anon e non admin non modificano bookings; admin può approvare/rifiutare correttamente; tentativi di alterare campi fuori contratto non aggirano gli invarianti. Le limitazioni desiderate dei campi vanno concordate prima di introdurre nuove restrizioni.

### Primo intervento sul codice, solo dopo nuova autorizzazione

Allineare `findBookingConflict` in `src/components/Admin/adminBookingUtils.js:128` al buffer già applicato da Netlify e dal database, dopo aver letto la definizione effettiva del vincolo per confermare i confini. È un cambiamento circoscritto con responsabilità chiara, senza migrazione o modifica delle regole.

Test minimi richiesti:

1. Azienda confermata 09:00–10:00 e studio richiesto 11:00: conflitto.
2. Caso speculare: richiesta azienda contro studio/video confermato nel buffer.
3. Confini di contatto degli intervalli conformi al DDL reale e alle funzioni Netlify.
4. Due aziende con buffer su entrambi gli intervalli.
5. Prenotazione stessa riga, altra data e stato non confirmed: nessun falso conflitto.
6. Appuntamenti senza azienda: comportamento ordinario invariato.
7. UI blocca l'approvazione e segnala il conflitto corretto; nessuna azione automatica viene avviata.

La garanzia DB rimane indipendente dalla UI. Nessuno di questi interventi è stato effettuato.

## File da preservare senza ristrutturazione generale

`src/main.jsx`, `ScrollToTop.jsx`, componenti presentazionali già piccoli, asset, struttura dei cataloghi e helper Turnstile non richiedono riscrittura per questa fase. Conservare validazioni ai confini, filtro pending nell'UPDATE, verifica amministratore server, limiti del corpo e separazione fra salvataggio e fallimento email. Qualunque revisione futura deve avere una ragione funzionale o di sicurezza documentata.
