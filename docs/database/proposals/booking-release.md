# Candidate, preflight e ripristino

Sequenza proposta dopo revisione separata: 01 per i confronti NULL, 02 per gli INSERT iniziali, 03 per sessioni amministrative attive, 04 per la conferma esplicita di un'alternativa accettata. Il codice applicativo che invia e conferma le proposte dipende da queste candidate.

Prima di qualsiasi rilascio, acquisire una copia revisionata del DDL e degli ACL correnti. Confrontare le quattro RPC con i fingerprint attesi, verificare che i nuovi nomi siano liberi e verificare policy, struttura di `auth.sessions`, grant del proprietario sulle tre colonne usate e capacità del proprietario di consultare `admin_users` con RLS. Controllare le dipendenze esterne prima di ridurre i grant esistenti del ruolo di servizio. Le candidate non modificano i ruoli di sistema o le fixture storiche.

Per l'invio servono un'origine pubblica esplicita e la configurazione del provider lato server. Lasciare la modalità email disabilitata fino all'approvazione dell'attivazione. Configurare la pubblicazione del modulo pubblico separatamente con `VITE_BOOKING_SUBMISSION_ENABLED=true`. Il provider può rifiutare l'invio e lasciare la proposta in bozza. Un esito incerto lascia la proposta in `sending`. Verificare l'esito con l'operatore prima di qualsiasi nuovo invio.

In caso di errore durante l'applicazione, annullare la transazione. Dopo l'applicazione, il ripristino richiede una finestra concordata. Prima disabilitare l'invio e l'inoltro pubblico e ritirare la versione applicativa che dipende dalle nuove RPC. Conservare le prenotazioni già confermate, i token registrati e le risposte ricevute. Nella transazione di ripristino:

1. Rimuovere `confirm_accepted_booking_proposal(bigint)`.
2. Ripristinare le tre espressioni delle policy dalla baseline revisionata e rimuovere `has_active_booking_admin_session()`.
3. Rimuovere il trigger `guard_booking_insert_trigger` e la funzione `guard_booking_insert()`.
4. Ripristinare le quattro RPC sostituite, mantenendo firme e ACL originali, dalla copia di DDL acquisita nel preflight.
5. Verificare il catalogo e notificare PostgREST. Annotare i controlli di sicurezza che il ripristino disattiva e tenere sospesa l'attivazione pubblica fino al nuovo collaudo.

La procedura è una proposta e richiede autorizzazione esplicita prima di ogni operazione remota.
