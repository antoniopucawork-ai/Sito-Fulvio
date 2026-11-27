# Verifiche hosted riservate allo staging

Il runner staging-smoke.mjs usa esclusivamente https://vyzestfbjiuafvkbzpmr.supabase.co e controlla il ref nei JWT delle chiavi legacy prima delle richieste. Il file JSON privato delle chiavi va passato come unico argomento. Le chiavi non vengono stampate.

```sh
node tests/security/hosted/staging-smoke.mjs /percorso/privato/keys.json
```

Il runner richiede la sessione Supabase CLI già autenticata e la baseline con candidate 01–04 applicata. Genera due utenti con password casuale e conferma amministrativa, senza inviti, una membership admin e tre richieste sintetiche. Le fixture rimangono nello staging e i riferimenti, con le credenziali sintetiche, sono salvati in una directory temporanea 700 con file 600 fuori dal repository.

Verifica logout e JWT revocato ancora valido, letture RLS, autoattribuzione ruolo, grant UPDATE per colonna, modalità e durate, approvazione manuale concorrente, approvatore falsificato, immutabilità, rifiuto e INSERT privilegiato definitivo. Non invia notifiche e non esegue chiamate ai provider email. Il runner locale dei 21 casi conserva le sue protezioni loopback.

Questa suite non certifica il browser, Netlify, la validazione Turnstile o il recapito. Non crea una fixture di JWT scaduto hosted e non la dichiara passata.

Dopo il primo runner, il file fixtures.json privato permette di verificare le RPC su una richiesta ancora pending:

```sh
node tests/security/hosted/staging-proposal-smoke.mjs /percorso/privato/keys.json /percorso/privato/fixtures.json
```

Questa seconda prova verifica preparazione, blocco del doppio invio, token malformato, risposta anticipata, completamento sintetico dell'invio, accettazione pending e token consumato. Il completamento del provider è simulato nello stato SQL e non prova una consegna Resend.
