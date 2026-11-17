# Inventario SQL, evidenze e preparazione delle migrazioni

## Fonte delle verifiche remote

Tutte le evidenze **U** provengono dalle verifiche Supabase riportate dall'utente nella richiesta di questa fase. Non sono stati acquisiti nuovi risultati remoti. L'assenza di DDL locale non implica assenza di protezioni remote.

## Oggetti conosciuti

| Oggetto | Verificato (U) | Ancora da recuperare (N) |
|---|---|---|
| `public.bookings` | Tabella esistente, RLS abilitata, policy SELECT/UPDATE basate su appartenenza ad admin_users | DDL, colonne e tipi, default, chiavi, indici, owner, RLS forzata, espressioni e ruoli delle policy, ACL complete |
| `public.admin_users` | Tabella esistente, RLS abilitata; authenticated legge solo la propria appartenenza | DDL, FK effettive, owner, ACL, policy complete, privilegi di modifica |
| `public.booking_proposal_tokens` | Tabella esistente, RLS abilitata; nessuna policy di accesso per anon/authenticated | DDL, collegamenti, indici, scadenza/consumo/revoca, owner e privilegi |
| `create_booking_request` | SECURITY DEFINER, eseguibile solo da service_role fra i ruoli verificati | Schema/firma, corpo, ritorno, owner, search_path, ACL complete, validazione e transazioni |
| `prepare_booking_proposal_send` | SECURITY DEFINER, medesimo limite di esecuzione | Firma, lock, token, idempotenza, stati, esito e dipendenze |
| `complete_booking_proposal_send` | SECURITY DEFINER, medesimo limite di esecuzione | Firma, gestione esiti certi/incerti, retry, stati e dipendenze |
| `respond_to_booking_proposal` | SECURITY DEFINER, medesimo limite di esecuzione | Firma, scadenza/monouso, atomicità, effetti sulla prenotazione |
| `guard_booking_approval` | SECURITY INVOKER; eseguibile anche da anon/authenticated | Firma/ritorno, corpo, owner, ACL e necessità dei permessi |
| `guard_booking_approval_trigger` | Trigger abilitato | Tabella target, funzione effettivamente collegata, timing, eventi, WHEN, livello riga/statement, modalità esatta di abilitazione |

Lo schema delle cinque funzioni va confermato: l'utente ne ha indicato i nomi, non le firme qualificate. Non inventare funzioni omonime né scegliere un overload arbitrariamente.

## Vincoli verificati

| Nome | Evidenza U | Da recuperare |
|---|---|---|
| `bookings_no_confirmed_overlap` | Presente e validato; vincolo di esclusione indicato dall'utente | Definizione, operatori, predicato, indici e differibilità |
| `bookings_no_confirmed_travel_overlap` | Presente e validato; considera 90 minuti prima/dopo le visite aziendali | Espressione esatta, confini, tipi temporali, predicato e dipendenze |
| `bookings_confirmed_without_proposal` | Presente e validato | Tipo ed espressione; non dedurre i casi ammessi dal nome |
| `bookings_proposal_status_check` | Presente e validato | Valori ammessi e comportamento con NULL |

Sono i vincoli comunicati, non necessariamente l'elenco completo. PK, FK, UNIQUE, NOT NULL, altri CHECK, default e indici devono ancora essere inventariati.

## Policy e privilegi: cosa non è dimostrato

- Le policy note non dimostrano l'assenza di altre policy permissive o grant aggiuntivi.
- RLS sui token senza policy anon/authenticated non è una prova generale di inaccessibilità per owner, ruoli di servizio o funzioni SECURITY DEFINER.
- Permessi RPC limitati fra ruoli verificati non equivalgono a un audit completo di PUBLIC, ereditarietà e owner.
- UPDATE di tabella e UPDATE di colonna vanno letti insieme. Un grant UPDATE a livello tabella non viene neutralizzato dalla sola assenza di grant su una colonna.
- `guard_booking_approval` richiede la verifica del tipo di ritorno: se è una funzione trigger, non dedurre dalla sola ACL che sia invocabile utilmente come RPC ordinaria. Non revocare permessi senza provarne le dipendenze.
- Non sono stati eseguiti test effettivi come anon, authenticated non admin, amministratore o service_role.

## Materiale già presente nel repository (L)

Non sono presenti file SQL tracciati né migrazioni SQL nella cronologia Git disponibile. Sono presenti codice Edge Function e `supabase/config.toml`:

- righe 60–65: migrazioni abilitate, `schema_paths = []`;
- righe 67–72: seed abilitato con riferimento a `./seed.sql`, file assente.

Questi sono fatti locali, non istruzioni a creare seed o modificare la configurazione in questa fase.

## Pacchetto di recupero necessario

1. Versione PostgreSQL, estensioni e schemi utilizzati.
2. Struttura completa delle tre tabelle, tipi applicativi e sequenze.
3. Vincoli e indici, distinguendo quelli generati da vincoli da quelli autonomi.
4. Definizioni delle cinque funzioni e di eventuali helper realmente dipendenti.
5. Trigger applicativi e loro stato.
6. Policy complete, flag RLS/FORCE RLS, owner e ACL di schema/oggetto/colonna.
7. Ruoli applicabili, ereditarietà e privilegi effettivi; mai password o configurazioni contenenti segreti.
8. Dipendenze verso Auth, estensioni, viste o altre relazioni effettivamente individuate.
9. Versioni del registro migrazioni, senza esportare indiscriminatamente statement storici.

Non raccogliere righe delle tabelle, token/hash, utenti Auth o credenziali. Non eseguire RPC di dominio durante l'ispezione.

## Proposta di struttura, non creata

```text
supabase/migrations/
  <timestamp>_baseline_booking_schema.sql
  <timestamp_successivo>_<modifica_futura>.sql
```

La documentazione rimane in `docs/database/`. Una sola fonte SQL eseguibile in migrations evita copie divergenti. Nessun file SQL è stato creato e nessuna baseline è stata ricostruita per supposizione.

Se si recuperano migrazioni originali, conservarne la storia. Se si recupera soltanto lo stato corrente, dichiarare che la baseline è una fotografia ricostruita dai cataloghi: non inventare una sequenza di modifiche storiche. La presenza di un registro remoto richiede una strategia di allineamento distinta; non eseguire migration repair o applicare la baseline al remoto esistente.

## Ordine di creazione da confermare sulle dipendenze

| Passo | Categoria | Condizioni |
|---|---|---|
| 1 | Prerequisiti Supabase, schemi ed estensioni | Non ricreare oggetti Auth/ruoli gestiti dalla piattaforma |
| 2 | Tipi applicativi ed eventuali funzioni necessarie ai tipi | Solo oggetti realmente recuperati |
| 3 | Sequenze autonome, tabelle e colonne | Identity e tipi riga seguono la tabella; non duplicarli |
| 4 | Funzioni per default, colonne generate e vincoli | Se richieste, precedono le espressioni dipendenti; suddividere il DDL secondo il grafo reale |
| 5 | Vincoli, indici e FK | Risolvere eventuali cicli creando le FK dopo le tabelle |
| 6 | Helper e RPC | Dopo le relazioni e funzioni richieste; preservare sicurezza e impostazioni |
| 7 | Trigger applicativi | Dopo tabella e funzione di trigger |
| 8 | Viste/altri oggetti dipendenti, se presenti | Collocazione secondo dipendenze effettive |
| 9 | Policy e flag RLS | Helper richiamati già esistenti; evitare finestre di esposizione nel futuro processo di installazione |
| 10 | Owner e privilegi finali | Riprodurre consapevolmente quelli effettivi, con verifica finale di accesso |

Non dedurre FK come `admin_users.user_id → auth.users.id` o `booking_proposal_tokens → bookings` prima di leggerle.

## Baseline esistente e modifiche future

La baseline dovrà conservare solo ciò che esiste, inclusi eventuali difetti documentati. Correzioni a grant, stati, RPC, idempotenza, buffer o notifiche avranno migrazioni successive e autorizzazione separata. Una definizione redatta perché contiene segreti non è una baseline riproducibile: segnalarla come lacuna, senza inserire segreti o sostituzioni silenziose.
