# Inizializzazione di studio-martello-staging

Destinazione **studio-martello-staging**, ref **`vyzestfbjiuafvkbzpmr`**, regione **eu-west-1**. Aprire il [SQL Editor del progetto di staging](https://supabase.com/dashboard/project/vyzestfbjiuafvkbzpmr/sql/new) e verificare visivamente nome e ref nella barra del progetto prima di ogni esecuzione. Il controllo SQL verifica database, ruolo, versione e collisioni. L'identità del progetto va confermata dal pannello.

Eseguire in tre query separate, nell'ordine, copiando ogni file per intero:

| Ordine | File | Esito atteso |
| --- | --- | --- |
| 1 | [01_preflight.sql](01_preflight.sql) | `STAGING_PREFLIGHT_OK`, database `postgres`, ruolo `postgres` e versione almeno 17 |
| 2 | **[02_initialize.sql](02_initialize.sql)** | Transazione conclusa con `COMMIT`. La baseline e le candidate 01–04 sono già incorporate. Questo è l'unico file che scrive |
| 3 | [03_postflight.sql](03_postflight.sql) | `STAGING_POSTFLIGHT_OK`, 3 tabelle, 35 colonne, 18 vincoli, 7 indici, 3 policy e 2 trigger applicativi |

Fermarsi al primo errore. Un'incompatibilità Auth, una collisione di nomi o un grant effettivo inatteso durante l'inizializzazione impedisce il commit. Non cambiare ruoli di sistema, policy native, grant globali o default ACL per far passare i controlli. Se una seconda esecuzione trova oggetti già presenti, verificare lo stato con il postflight. Eseguire il postflight prima di creare fixture o utenti applicativi.

Lo script usa `auth.users`, `auth.sessions`, `auth.uid()` e `auth.jwt()` nativi. Non crea utenti, prenotazioni, estensioni, ruoli o segreti. Gli indici GiST sui range di data/ora usano l'operator class nativa di PostgreSQL. La baseline applicativa e le candidate provengono dal commit `75210138c235c48dbe0246acd3fe2523a27b40c6`. Le candidate sono applicate nella stessa transazione della baseline e i controlli finali avvengono prima del commit.

L'inizializzazione del database lascia separati i passi Netlify, Edge, Turnstile e Resend. Mantenere `BOOKING_SUBMISSION_ENABLED=false` e `VITE_BOOKING_SUBMISSION_ENABLED=false` per l'invio pubblico. Le verifiche del progetto ospitato e l'esecuzione dei file restano operazioni esplicite di Antonio.
