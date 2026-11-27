# Accessi e configurazione dei provider di staging

Destinazioni autorizzate: Supabase vyzestfbjiuafvkbzpmr, Netlify 70dcf0c4-2fd6-4f2d-9cc8-a9eb679aa221, hostname studio-martello-staging.netlify.app, account Cloudflare 603b0123ff75d5d2565458a5ff520b25.

## Credenziale Cloudflare esposta

Il token denominato fulvio-staging-turnstile è stato dichiarato esposto da Antonio. Non usarlo per verifiche, revoca via API o gestione widget. La revoca va eseguita dalla sessione autenticata di Antonio nel pannello Cloudflare. Il permesso Turnstile Edit non dà una capacità generale di revoca dei token utente.

Nel pannello API Tokens revocare il token esposto, crearne uno nuovo denominato fulvio-staging-turnstile-v2, limitato al solo account indicato e con Turnstile Edit. Mantenere una scadenza breve. Conservare il nuovo valore solo nel file privato concordato. Impostare CLOUDFLARE_TOKEN_REPLACED_CONFIRMED=true esclusivamente dopo la revoca e sostituzione. Nessun valore in chat o nel repository.

## Widget dedicato predisposto

Configurazione prevista:

```json
{
  "name": "studio-martello-staging",
  "domains": ["studio-martello-staging.netlify.app"],
  "mode": "managed",
  "bot_fight_mode": false
}
```

Prima della creazione verificare token, account e quota gratuita. Cercare un eventuale widget omonimo e fermarsi se hostname o proprietario differiscono. Salvare sitekey in VITE_TURNSTILE_SITE_KEY del solo sito Netlify staging e secret in TURNSTILE_SECRET_KEY della sola Edge staging. BOOKING_TURNSTILE_HOSTNAME deve coincidere con l'hostname indicato. La configurazione di produzione resta separata.

## Resend

Creare una nuova chiave chiamata fulvio-staging-resend, con Sending access e limitata al dominio mittente ammesso per il test. Scrivere nel file privato RESEND_API_KEY e BOOKING_SENDER_EMAIL. Se manca un dominio verificato dedicato, comunicare la disponibilità del mittente di test onboarding@resend.dev senza acquistare domini o cambiare DNS. L'effettiva accettazione del mittente di test sul simulatore va provata prima di dichiarare il percorso email riuscito.

Configurazione prevista del solo sito staging:

- BOOKING_NOTIFICATION_EMAIL_MODE=test
- BOOKING_NOTIFICATION_EMAIL=delivered+fulvio-staging-request@resend.dev
- BOOKING_PROPOSAL_EMAIL_MODE=test
- BOOKING_PROPOSAL_TEST_EMAIL=delivered+fulvio-staging-proposal@resend.dev
- BOOKING_PROPOSAL_PUBLIC_ORIGIN=https://studio-martello-staging.netlify.app

I flag BOOKING_SUBMISSION_ENABLED e VITE_BOOKING_SUBMISSION_ENABLED restano false fino alla verifica del widget e dei provider. Durante il collaudo si potranno abilitare esclusivamente sul sito SSO di staging. Il progetto pubblico resta disabilitato. Le email simulate consumano quota Resend.

## Sequenza di collaudo

1. Confermare la revoca del token esposto e leggere dal file privato solo le credenziali sostitutive.
2. Creare o verificare il widget dedicato, configurare i segreti Edge e il sito staging.
3. Verificare quota gratuita Resend e un invio al simulatore. Richiedere ad Antonio la verifica nel pannello se la chiave Sending access non consente il recupero del messaggio.
4. Distribuire la configurazione del solo sito staging dopo verifica SSO su URL stabile e immutabile.
5. In una sessione browser autenticata al SSO verificare token reale, creazione pending e notifiche. Provare rifiuto, proposta, risposta e conferma manuale con dati sintetici.
6. Ripristinare i flag false al termine e registrare gli esiti effettivi.

La sessione corrente non espone controllo del browser autenticato. Il collaudo via API di Auth/RLS è distinto dalla verifica browser → Netlify → Edge → Turnstile e dall'osservazione delle notifiche.
