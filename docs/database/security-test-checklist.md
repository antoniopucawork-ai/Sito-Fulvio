# Checklist sicurezza, integrità e concorrenza

## Stato e ambiente

Tutti i test seguenti sono **da eseguire**. Le verifiche U già riportate dall'utente sono descritte nell'inventario: non sostituiscono prove effettive con ruoli differenti.

In questa fase non si esegue alcun test remoto. In futuro le prove che scrivono dati, creano utenti/token o inviano email richiedono autorizzazione e un ambiente isolato con dati sintetici, provider simulati o caselle di test. Anche una scrittura seguita da ROLLBACK resta fuori dal perimetro remoto autorizzato; inoltre eventuali effetti esterni non sono necessariamente annullabili.

Non inserire nei risultati JWT, token, hash, password, indirizzi reali o corpi di prenotazioni. Registrare identificativi sintetici, ruolo, operazione, esito atteso/effettivo, SQLSTATE e revisione testata.

## A — Raccolta e privilegi (sola lettura futura)

- [ ] Acquisire DDL delle tre tabelle e firme/corpi delle cinque funzioni senza segreti.
- [ ] Confermare RLS, FORCE RLS, owner, tutte le policy e loro combinazione permissiva/restrittiva.
- [ ] Acquisire ACL dirette, grant di PUBLIC, privilegi predefiniti ed ereditarietà.
- [ ] Eseguire Q5 per UPDATE di ogni colonna di bookings; leggere anche il grant UPDATE di tabella.
- [ ] Mappare i campi che il browser deve poter aggiornare secondo il contratto attuale: status, updated_at, approved_by, approved_at.
- [ ] Valutare separatamente campi cliente, date/durate, proposta e identificativi: capacità di modifica effettiva e protezioni del trigger/DB.
- [ ] Verificare schema, search_path e riferimenti qualificati delle funzioni SECURITY DEFINER.
- [ ] Confermare il ritorno e il collegamento di guard_booking_approval; valutare la necessità di EXECUTE anon/authenticated senza revoche automatiche.
- [ ] Verificare vincoli, indici, differibilità e stato reale del trigger; non ricavare l'espressione dal nome.

## B — Accessi effettivi (solo ambiente isolato, futura autorizzazione)

| Identità | Prova | Esito da verificare |
|---|---|---|
| anon | SELECT/INSERT/UPDATE/DELETE diretti sulle tre tabelle | Nessun accesso ai dati o modifiche non autorizzate |
| authenticated non admin | SELECT/UPDATE bookings | Nessuna visibilità/modifica delle prenotazioni |
| authenticated non admin | Lettura admin_users e tentativo di autoattribuzione | Nessuna appartenenza inventata; nessuna scrittura autorizzata per promuoversi |
| admin A | SELECT admin_users | Solo propria appartenenza, non quella di admin B |
| admin | SELECT bookings e approvazione/rifiuto consentiti | Operazioni valide riuscite, invarianti preservati |
| admin | Modifica diretta di colonne fuori contratto | Esito conforme alla politica esplicitamente approvata; nessun aggiramento di stato, durata o approvazione |
| anon/authenticated/admin | Accesso diretto booking_proposal_tokens | Nessuna esposizione di token/hash o modifica non autorizzata |
| anon/authenticated | Quattro RPC SECURITY DEFINER | Esecuzione negata, prima di qualunque effetto |
| service_role | Quattro RPC con input sintetici | Operazioni conformi al contratto; nessuna conferma automatica |

Separare test SQL con ruolo/claim controllati e test PostgREST/Auth con sessioni reali dell'ambiente di prova. SET ROLE da solo non riproduce auth.uid(). Non fare passare un test di RLS utilizzando il proprietario della tabella o un ruolo con bypass.

## C — Richieste e approvazione manuale

- [ ] Richiesta valida crea pending, anche se il client tenta status confirmed o durata alterata.
- [ ] Weekend, date inesistenti, passato, pausa pranzo e slot disallineati vengono respinti ai confini previsti.
- [ ] Video 30 minuti; studio/azienda 60; nessuna modifica delle durate durante il refactoring.
- [ ] Solo un amministratore può produrre una conferma valida; metadati approved_by/approved_at coerenti con le regole reali del trigger.
- [ ] Rifiuto e approvazione sulla stessa richiesta non possono entrambi riuscire.
- [ ] Una richiesta divenuta terminale non è modificata da un comando basato su stato precedente.
- [ ] Vincolo bookings_confirmed_without_proposal testato con tutti gli stati effettivamente ammessi.
- [ ] Accettazione della proposta lascia l'appuntamento non confermato; la successiva conferma richiede un comando manuale distinto.

## D — Conflitti e viaggio

- [ ] Sovrapposizione effettiva di due appuntamenti confermati respinta.
- [ ] Esempio di caratterizzazione: azienda 09:00–10:00 e studio alle 11:00 in conflitto per il viaggio; studio alle 11:30 al confine dell'intervallo, da verificare sul DDL (anche se non è uno slot pubblico studio).
- [ ] Test simmetrico: appuntamento esistente azienda e richiesta studio/video, e viceversa.
- [ ] Due aziende: 90 minuti applicati prima e dopo a entrambe, senza reinterpretare come buffer complessivo unico.
- [ ] Prenotazioni pending/rejected/cancelled e proposte non devono occupare il calendario se così previsto dai predicati reali.
- [ ] Stesse ore su date differenti non producono falsi conflitti; casi a cavallo di data/fuso valutati sul tipo SQL reale.
- [ ] Confini di intervallo, Europe/Rome e cambio dell'ora verificati senza introdurre nuove regole.
- [ ] UI, disponibilità Netlify e vincolo DB concordano sulla medesima matrice.

## E — Proposte, token e invio

- [ ] Acquisire prima firme e semantica delle RPC prepare/complete; nessuna aspettativa derivata soltanto dai nomi.
- [ ] Bozza modificabile soltanto quando consentito dallo stato effettivo.
- [ ] Invio in corso non può essere sovrascritto da un salvataggio bozza.
- [ ] Doppia preparazione concorrente non produce due invii attivi della stessa versione.
- [ ] Token scaduto, consumato, revocato, sostituito o malformato non produce transizioni.
- [ ] Accettazione e rifiuto concorrenti: una sola decisione terminale, nessuna conferma automatica.
- [ ] Apertura GET del link non modifica lo stato; serve un'azione POST esplicita.
- [ ] Esito provider certo, rifiutato, timeout/incerto: stati e recupero definiti dal contratto approvato.
- [ ] Retry con stessa chiave/versione non invia duplicati né rigenera inconsapevolmente una proposta diversa.
- [ ] Un completamento tardivo non sovrascrive una proposta successiva.
- [ ] Conferma finale dell'alternativa applica data/ora corretti e ricontrolla atomicamente i conflitti.

## F — Prove di concorrenza

Usare due connessioni indipendenti e una barriera di sincronizzazione, senza affidarsi al solo doppio click o a ritardi casuali. Registrare entrambe le risposte e lo stato finale in ambiente isolato.

| Caso | Invariante da verificare |
|---|---|
| Conferma di due richieste diverse con slot sovrapposti | Al massimo una conferma persistita |
| Conferma di richieste in conflitto solo per viaggio | Al massimo una conferma persistita |
| Approva e rifiuta stessa richiesta | Un solo esito coerente |
| Salva bozza mentre parte l'invio | Nessuna sovrascrittura di sending/sent |
| Due modifiche di bozza sulla stessa versione | Nessuna perdita silenziosa: conflitto o serializzazione documentata |
| Accetta e rifiuta stesso token | Una sola decisione efficace |
| Conferma slot mentre il cliente accetta alternativa | Accettazione separata dalla conferma; conflitto gestito alla conferma |
| Timeout dopo salvataggio e successivo retry | Duplicazione evitata o comportamento esplicitamente documentato |

Verificare lo SQLSTATE effettivo. Il codice locale gestisce 23P01 e 23514, ma il messaggio finale di trigger/RPC può essere diverso.

## Criterio di uscita

Nessuna casella è completata solo perché un oggetto esiste o una query di privilegi restituisce true. Prima dell'attivazione servono risultati riproducibili per accesso effettivo, transizioni, buffer e concorrenza, senza alterare il requisito di approvazione manuale.
