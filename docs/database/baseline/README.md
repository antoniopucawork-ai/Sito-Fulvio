# Baseline applicativa del 27 novembre 2026

La baseline riproduce i metadati applicativi osservati nel dossier fornito dal proprietario. Comprende tre tabelle, 35 colonne, 18 vincoli, 7 indici, 2 identity e sequenze, 3 policy RLS, il trigger di approvazione e le cinque funzioni applicative dello snapshot. I fingerprint delle quattro RPC corrispondono alle precondizioni delle candidate. Nel dossier i due backslash delle espressioni regolari di creazione sono escaping dell'export testuale. La definizione conservata nello snapshot ha un solo backslash e ha superato la creazione di richieste sintetiche.

Lo stack usa PostgreSQL 17.11. Le 50 colonne osservate di `auth.users` e `auth.sessions` coincidono per posizione, nome, tipo e nullabilità. Le sei estensioni coincidono per schema e versione. Il trigger DDL `ensure_rls` e la sua funzione `rls_auto_enable` appartengono alla configurazione del progetto osservato e sono assenti nello stack. La baseline abilita RLS sulle tre tabelle senza ricreare event trigger di piattaforma. Il modello nativo di privilegi dello stack non viene ridefinito. Restano da accertare versione esatta del server hosted, membership dei ruoli, default ACL e ACL di schema, proprietari e dipendenze indirette complete di Auth, nonché la matrice dei privilegi effettivi per colonna, sequenze e funzioni sul remoto. Gli ACL espliciti del dossier sono riprodotti come privilegi effettivi sugli oggetti applicativi. La rappresentazione di un ACL implicito può differire da quella esplicita.

La visita aziendale resta di 60 minuti con 90 minuti prima e dopo nel vincolo GiST. Il percorso applicativo conserva l'accettazione cliente nello stato `pending`. Le candidate e la baseline rimangono fuori da `supabase/migrations`.

## Ripetere il collaudo

Dalla radice del repository, seguire l'avvio Compose documentato nei [test di sicurezza](../../../tests/security/README.md). Usare soltanto un progetto sintetico vuoto, con le porte già verificate:

```sh
node tests/security/local/run-compose-sql.mjs --load-baseline "$task_security_runtime/compose.env"
node tests/security/local/run-compose-sql.mjs --baseline "$task_security_runtime/compose.env"
node tests/security/local/run-compose-sql.mjs --candidate "$task_security_runtime/compose.env"
```

Il runner Compose usa il socket Unix PostgreSQL nel container, senza pubblicare la porta del database. La baseline esegue le verifiche di compatibilità. I casi NULL e INSERT si eseguono sulle protezioni candidate. Il DDL delle candidate 01 e 02 e le fixture delle due regressioni sono racchiusi nella transazione annullata.

Per i test HTTP occorre inoltre applicare nell'ordine le candidate 01–04 al solo volume sintetico, in una transazione, e notificare PostgREST con `NOTIFY pgrst, 'reload schema'` prima del commit. I due runner ricontrollano l'isolamento e generano fixture distinte. Il provider della prova funzionale è simulato in memoria.

```sh
node tests/security/local/run-api-fixtures.mjs "$task_security_runtime/compose.env"
node tests/security/local/run-proposal-flow.mjs "$task_security_runtime/compose.env"
```

I test HTTP persistono soltanto fixture sintetiche nel volume. Per ripetere la baseline originaria dopo aver applicato le candidate al volume, fermare il progetto e avviarne uno sintetico nuovo.
