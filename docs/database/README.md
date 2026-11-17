# Database — documentazione e preparazione del refactoring

Data: 4 novembre 2026. Branch di riferimento: `feature/sistema-prenotazioni`, HEAD `00ac5ee`.
Repository: `/Users/antoniopuca/Documents/SITI CLIENTI/Sito-Fulvio`.

## Scopo e limiti

Questa documentazione descrive il contratto tra codice e database, registra le verifiche Supabase comunicate dal proprietario e prepara il recupero delle definizioni SQL. Non costituisce una baseline eseguibile e non certifica lo stato completo del database remoto.

In questa attività sono autorizzati esclusivamente nuovi documenti sotto `docs/database/`. Nessuna modifica al codice, alle regole di prenotazione, al database o alla cronologia Git. Nessuna migrazione, conferma automatica, email, commit, push o deploy. Nessun file `.env`, credenziale o dato applicativo viene letto o incorporato.

## Documenti

| Documento | Contenuto |
|---|---|
| [architecture.md](architecture.md) | Flussi React, Netlify, Edge Function e database; confini di sicurezza e contratto applicativo |
| [sql-inventory.md](sql-inventory.md) | Oggetti noti, provenienza delle evidenze, lacune e proposta di organizzazione delle migrazioni |
| [read-only-queries.md](read-only-queries.md) | Raccolta progressiva di metadati e definizioni mediante SELECT sui cataloghi |
| [security-test-checklist.md](security-test-checklist.md) | Verifiche di accesso, privilegi, transizioni e concorrenza, tutte ancora da eseguire |
| [refactoring-plan.md](refactoring-plan.md) | Priorità, dipendenze, criteri di completamento e primo intervento consigliato |

## Classificazione delle evidenze

- **U — Verificato su Supabase, riportato dall'utente:** fatti comunicati nella richiesta della Fase 1. Non sono nuove interrogazioni eseguite durante questa attività. Mancano output originali, timestamp della verifica remota, firme e DDL completi.
- **L — Verificato nel codice locale:** lettura del working tree, inclusi file non tracciati. I riferimenti indicano percorsi e righe al momento della stesura.
- **A — Audit precedente:** riproduzioni in memoria con richieste HTTP simulate; non sono test del database remoto.
- **N — Non disponibile/non verificato:** non dedurre una definizione dall'assenza nel repository o dal nome di un oggetto.
- **F — Futuro:** proposta o test subordinato a una nuova autorizzazione. Non descrive il sistema già implementato.

Non sono state eseguite query remote in questa attività. Nessun test della checklist è implicitamente superato.

## Stato aggiornato rispetto all'audit

RLS, vincoli contro sovrapposizioni e trigger di approvazione non vanno più indicati come assenti o totalmente ignoti: la loro presenza è stata verificata dall'utente (U). Restano da recuperare le definizioni esatte e da eseguire prove con identità differenti. La divergenza dei buffer nella UI resta un difetto locale; la presenza del vincolo DB impedisce di dedurne automaticamente una doppia conferma persistita.

Le quattro RPC SECURITY DEFINER sono eseguibili soltanto da `service_role` **fra i ruoli verificati**. Non estendere questa conclusione a proprietari, PUBLIC, altri ruoli, ereditarietà o bypass senza le relative evidenze.

## Criteri di completamento della preparazione SQL

1. Inventario con firme, dipendenze, proprietari e oggetti gestiti dalla piattaforma distinti da quelli applicativi.
2. Definizioni complete recuperate e prive di segreti, oppure lacune dichiarate.
3. ACL dirette, privilegi effettivi sulle colonne, RLS e impostazioni delle funzioni documentati.
4. Baseline dello stato esistente separata da qualunque correzione futura.
5. Ricostruzione e test soltanto in ambiente isolato e con autorizzazione successiva.

Creare i documenti non equivale a versionarli in Git: non è stato eseguito alcun commit.
