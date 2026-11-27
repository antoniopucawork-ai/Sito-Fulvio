# Recupero SQL mediante interrogazioni di sola lettura

Stato: query preparate e revisionate staticamente, **non eseguite sul database**. Nessuna query legge righe delle tabelle applicative o richiama RPC di dominio. Non sono un dump completo né una migrazione.

## Procedura e tutela dei segreti

1. Usare una sessione già autorizzata tramite il responsabile del database; non condividere stringhe di connessione o credenziali.
2. Eseguire prima Q1–Q7 (metadati); ampliare il perimetro soltanto agli oggetti individuati.
3. Q8 restituisce definizioni testuali: funzioni, default, policy, indici e trigger possono contenere letterali sensibili. Il responsabile deve prima confermare che gli oggetti selezionati siano privi di segreti. In caso contrario fornire soltanto definizioni redatte e registrare la lacuna. Non tentare una redazione automatica che presuma di riconoscere ogni segreto.
4. Non interrogare Vault, contenuti Auth, configurazioni complete dei ruoli, job/webhook, token o righe cliente. Non usare SELECT * sulle tabelle applicative.
5. Salvare in futuro soltanto risultati revisionati e non sensibili, con versione server, ambito, data effettiva di acquisizione e query utilizzata.

Se il client mantiene la stessa sessione, usare il contenitore seguente per ciascun gruppo. Non lasciare transazioni aperte a lungo. In client che separano le esecuzioni, non assumere che una transazione iniziata in un'altra scheda sia ancora attiva.

```sql
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
-- SELECT del gruppo
ROLLBACK;
```

Le query usano costrutti disponibili nel PostgreSQL 17 configurato localmente. Q1 deve verificare la versione remota; in caso di errore di compatibilità non modificare lo schema per adattarlo alle query.

## Q1 — Ambiente e oggetti conosciuti

```sql
SELECT current_setting('server_version') AS postgres_version,
       current_setting('TimeZone') AS session_timezone;

SELECT e.extname, e.extversion, n.nspname AS extension_schema
FROM pg_extension e
JOIN pg_namespace n ON n.oid = e.extnamespace
ORDER BY e.extname;

SELECT n.nspname AS schema_name, c.relname, c.relkind,
       pg_get_userbyid(c.relowner) AS owner,
       c.relrowsecurity AS rls_enabled,
       c.relforcerowsecurity AS rls_forced
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('bookings', 'admin_users', 'booking_proposal_tokens')
ORDER BY c.relname;

SELECT p.oid, n.nspname AS schema_name, p.proname,
       pg_get_function_identity_arguments(p.oid) AS identity_arguments,
       p.proargnames AS argument_names,
       pg_get_function_result(p.oid) AS result_type,
       l.lanname AS language, pg_get_userbyid(p.proowner) AS owner,
       p.prosecdef AS security_definer, p.provolatile AS volatility,
       p.proisstrict AS strict, p.proleakproof AS leakproof,
       p.proparallel AS parallel_mode, p.proacl,
       ARRAY(SELECT setting FROM unnest(p.proconfig) AS cfg(setting)
             WHERE split_part(setting, '=', 1) IN ('search_path', 'row_security'))
         AS relevant_settings
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
JOIN pg_language l ON l.oid = p.prolang
WHERE p.proname IN ('create_booking_request', 'guard_booking_approval',
  'prepare_booking_proposal_send', 'complete_booking_proposal_send',
  'respond_to_booking_proposal')
  AND p.prokind IN ('f', 'p')
  AND n.nspname NOT IN ('pg_catalog', 'information_schema')
ORDER BY n.nspname, p.proname, identity_arguments;
```

Conservare tutti gli overload. Un risultato assente non prova la non esistenza senza verificare contesto e permessi. Non esportare proconfig completo: può contenere impostazioni applicative sensibili. La definizione integrale sarà recuperata soltanto con Q8.

## Q2 — Colonne, tipi e sequenze

```sql
SELECT c.oid::regclass AS relation_name, a.attnum, a.attname,
       format_type(a.atttypid, a.atttypmod) AS data_type,
       a.attnotnull, a.attidentity, a.attgenerated,
       ad.oid AS expression_oid,
       tn.nspname AS type_schema, t.typname, t.typtype,
       CASE WHEN a.attcollation = 0 THEN NULL
            ELSE a.attcollation::regcollation::text END AS collation
FROM pg_attribute a
JOIN pg_class c ON c.oid = a.attrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN pg_type t ON t.oid = a.atttypid
JOIN pg_namespace tn ON tn.oid = t.typnamespace
LEFT JOIN pg_attrdef ad ON ad.adrelid = a.attrelid AND ad.adnum = a.attnum
WHERE n.nspname = 'public'
  AND c.relname IN ('bookings', 'admin_users', 'booking_proposal_tokens')
  AND a.attnum > 0 AND NOT a.attisdropped
ORDER BY c.relname, a.attnum;

SELECT s.oid::regclass AS sequence_name,
       d.refobjid::regclass AS owning_relation, a.attname AS owning_column,
       d.deptype, format_type(q.seqtypid, NULL) AS sequence_type,
       q.seqstart, q.seqincrement, q.seqmin, q.seqmax, q.seqcache, q.seqcycle,
       pg_get_userbyid(s.relowner) AS owner, s.relacl
FROM pg_class s
JOIN pg_sequence q ON q.seqrelid = s.oid
JOIN pg_depend d ON d.classid = 'pg_class'::regclass AND d.objid = s.oid
  AND d.refclassid = 'pg_class'::regclass AND d.deptype IN ('a', 'i')
JOIN pg_attribute a ON a.attrelid = d.refobjid AND a.attnum = d.refobjsubid
WHERE s.relkind = 'S' AND d.refobjid IN (
  to_regclass('public.bookings'), to_regclass('public.admin_users'),
  to_regclass('public.booking_proposal_tokens'))
ORDER BY s.oid::regclass::text;

SELECT t.oid, n.nspname, t.typname, t.typtype,
       CASE WHEN t.typbasetype = 0 THEN NULL
            ELSE format_type(t.typbasetype, t.typtypmod) END AS domain_base_type,
       t.typnotnull, t.typrelid, t.typelem
FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
WHERE n.nspname = 'public'
ORDER BY t.typname;

SELECT t.oid::regtype AS enum_type, e.enumsortorder, e.enumlabel
FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
JOIN pg_namespace n ON n.oid = t.typnamespace
WHERE n.nspname = 'public'
ORDER BY t.oid::regtype::text, e.enumsortorder;
```

Non legge last_value e non invoca nextval/setval. Tipi riga, array automatici, oggetti identity ed elementi di estensione non vanno ricreati separatamente. Eventuali domini, range, compositi o partizioni richiedono estrazione dedicata dopo l'inventario; estendere l'elenco schemi se Q6 individua dipendenze altrove.

## Q3 — Vincoli, indici e trigger: inventario

```sql
SELECT con.oid, con.conrelid::regclass AS relation_name, con.conname,
       con.contype, con.condeferrable, con.condeferred, con.convalidated,
       NULLIF(con.confrelid, 0)::regclass AS referenced_relation
FROM pg_constraint con
WHERE con.conrelid IN (to_regclass('public.bookings'),
  to_regclass('public.admin_users'), to_regclass('public.booking_proposal_tokens'))
ORDER BY con.conrelid::regclass::text, con.conname;

SELECT i.indexrelid AS index_oid, i.indrelid::regclass AS relation_name,
       i.indexrelid::regclass AS index_name, i.indisunique, i.indisprimary,
       i.indisexclusion, i.indisvalid, i.indisready
FROM pg_index i
WHERE i.indrelid IN (to_regclass('public.bookings'),
  to_regclass('public.admin_users'), to_regclass('public.booking_proposal_tokens'))
ORDER BY i.indrelid::regclass::text, i.indexrelid::regclass::text;

SELECT t.oid, t.tgrelid::regclass AS relation_name, t.tgname,
       t.tgenabled, t.tgfoid::regprocedure AS trigger_function
FROM pg_trigger t
WHERE t.tgrelid IN (to_regclass('public.bookings'),
  to_regclass('public.admin_users'), to_regclass('public.booking_proposal_tokens'))
  AND NOT t.tgisinternal
ORDER BY t.tgrelid::regclass::text, t.tgname;
```

Non escludere gli altri vincoli soltanto perché non citati nella richiesta. Recuperare la relazione effettiva fra trigger e funzione, senza dedurla dal nome.

## Q4 — Policy e ACL dirette

```sql
SELECT p.oid, p.polrelid::regclass AS relation_name, p.polname,
       p.polcmd, p.polpermissive,
       ARRAY(SELECT CASE WHEN role_oid = 0 THEN 'PUBLIC'
                         ELSE pg_get_userbyid(role_oid)::text END
             FROM unnest(p.polroles) AS r(role_oid)) AS roles
FROM pg_policy p
WHERE p.polrelid IN (to_regclass('public.bookings'),
  to_regclass('public.admin_users'), to_regclass('public.booking_proposal_tokens'))
ORDER BY p.polrelid::regclass::text, p.polname;

SELECT n.nspname, pg_get_userbyid(n.nspowner) AS owner, n.nspacl
FROM pg_namespace n WHERE n.nspname = 'public';

SELECT c.oid::regclass AS relation_name,
       pg_get_userbyid(c.relowner) AS owner, c.relacl
FROM pg_class c
WHERE c.oid IN (to_regclass('public.bookings'), to_regclass('public.admin_users'),
  to_regclass('public.booking_proposal_tokens'));

SELECT a.attrelid::regclass AS relation_name, a.attname, a.attacl
FROM pg_attribute a
WHERE a.attrelid IN (to_regclass('public.bookings'),
  to_regclass('public.admin_users'), to_regclass('public.booking_proposal_tokens'))
  AND a.attnum > 0 AND NOT a.attisdropped AND a.attacl IS NOT NULL;

SELECT pg_get_userbyid(d.defaclrole) AS owner,
       CASE WHEN d.defaclnamespace = 0 THEN '(global)'
            ELSE d.defaclnamespace::regnamespace::text END AS schema_scope,
       d.defaclobjtype, d.defaclacl
FROM pg_default_acl d
WHERE d.defaclnamespace = 0 OR d.defaclnamespace = (
  SELECT oid FROM pg_namespace WHERE nspname = 'public');

SELECT rolname, rolcanlogin, rolinherit, rolbypassrls, rolsuper
FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role');

SELECT parent.rolname AS granted_role, member.rolname AS member_role,
       m.admin_option
FROM pg_auth_members m
JOIN pg_roles parent ON parent.oid = m.roleid
JOIN pg_roles member ON member.oid = m.member
WHERE parent.rolname IN ('anon', 'authenticated', 'service_role')
   OR member.rolname IN ('anon', 'authenticated', 'service_role')
ORDER BY granted_role, member_role;
```

Ampliare la verifica agli owner e ai ruoli intermedi emersi. ACL NULL significa privilegi predefiniti, non necessariamente nessun accesso. La vista pg_roles non espone password utilizzabili; non interrogare pg_authid.

## Q5 — Privilegi effettivi, incluse le colonne UPDATE

```sql
SELECT r.rolname, c.oid::regclass AS relation_name,
       has_schema_privilege(r.oid, c.relnamespace, 'USAGE') AS schema_usage,
       has_table_privilege(r.oid, c.oid, 'SELECT') AS table_select,
       has_table_privilege(r.oid, c.oid, 'INSERT') AS table_insert,
       has_table_privilege(r.oid, c.oid, 'UPDATE') AS table_update,
       has_table_privilege(r.oid, c.oid, 'DELETE') AS table_delete,
       has_table_privilege(r.oid, c.oid, 'TRUNCATE') AS table_truncate
FROM pg_roles r CROSS JOIN pg_class c
WHERE r.rolname IN ('anon', 'authenticated', 'service_role')
  AND c.oid IN (to_regclass('public.bookings'), to_regclass('public.admin_users'),
    to_regclass('public.booking_proposal_tokens'))
ORDER BY r.rolname, c.oid::regclass::text;

SELECT r.rolname, a.attname AS column_name,
       has_column_privilege(r.oid, a.attrelid, a.attnum, 'SELECT') AS can_select,
       has_column_privilege(r.oid, a.attrelid, a.attnum, 'UPDATE') AS can_update
FROM pg_roles r CROSS JOIN pg_attribute a
WHERE r.rolname IN ('anon', 'authenticated', 'service_role')
  AND a.attrelid = to_regclass('public.bookings')
  AND a.attnum > 0 AND NOT a.attisdropped
ORDER BY r.rolname, a.attnum;

SELECT r.rolname, n.nspname AS schema_name, p.proname,
       pg_get_function_identity_arguments(p.oid) AS identity_arguments,
       has_function_privilege(r.oid, p.oid, 'EXECUTE') AS can_execute
FROM pg_roles r CROSS JOIN pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE r.rolname IN ('anon', 'authenticated', 'service_role')
  AND n.nspname NOT IN ('pg_catalog', 'information_schema')
  AND p.proname IN ('create_booking_request', 'guard_booking_approval',
    'prepare_booking_proposal_send', 'complete_booking_proposal_send',
    'respond_to_booking_proposal')
ORDER BY n.nspname, p.proname, identity_arguments, r.rolname;

-- ACL effettiva di funzione, inclusi i privilegi predefiniti di PUBLIC.
SELECT n.nspname, p.proname,
       pg_get_function_identity_arguments(p.oid) AS identity_arguments,
       CASE WHEN x.grantee = 0 THEN 'PUBLIC'
            ELSE pg_get_userbyid(x.grantee)::text END AS grantee,
       pg_get_userbyid(x.grantor) AS grantor,
       x.privilege_type, x.is_grantable
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
CROSS JOIN LATERAL aclexplode(
  coalesce(p.proacl, acldefault('f', p.proowner))) AS x
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
  AND p.proname IN ('create_booking_request', 'guard_booking_approval',
    'prepare_booking_proposal_send', 'complete_booking_proposal_send',
    'respond_to_booking_proposal')
ORDER BY n.nspname, p.proname, identity_arguments, grantee;
```

Queste funzioni verificano privilegi, non l'esito finale delle policy per un'identità JWT. Per authenticated, admin e non admin condividono il ruolo DB: la differenza dipende dai claim e dalle policy. `can_update = true` non significa che una riga superi RLS o trigger. Non eseguire UPDATE per verificarlo sul remoto in questa fase.

## Q6 — Dipendenze registrate

```sql
SELECT obj.type AS object_type, obj.schema AS object_schema,
       obj.identity AS object_identity,
       ref.type AS referenced_type, ref.schema AS referenced_schema,
       ref.identity AS referenced_identity, d.deptype
FROM pg_depend d
CROSS JOIN LATERAL
  pg_identify_object(d.classid, d.objid, d.objsubid) AS obj
CROSS JOIN LATERAL
  pg_identify_object(d.refclassid, d.refobjid, d.refobjsubid) AS ref
WHERE obj.schema = 'public' OR ref.schema = 'public'
ORDER BY object_identity, referenced_identity;
```

Questa è una ricognizione ampia di metadati. Restringere successivamente agli oggetti applicativi e seguire le dipendenze oltre public. `deptype = e` identifica appartenenze a estensioni. Non copiare il DDL interno delle estensioni. pg_depend non esaurisce i riferimenti nei corpi PL/pgSQL o in SQL dinamico: ispezionare i corpi autorizzati, senza eseguirli.

## Q7 — Versioni delle migrazioni

```sql
SELECT to_regclass('supabase_migrations.schema_migrations')
  AS migration_history_relation;
```

Solo se esiste e l'accesso è autorizzato:

```sql
SELECT version FROM supabase_migrations.schema_migrations ORDER BY version;
```

Non leggere indiscriminatamente gli statement storici. Non modificare la tabella delle migrazioni e non eseguire repair.

## Q8 — Definizioni complete, dopo verifica preventiva dell'assenza di segreti

```sql
SELECT ad.adrelid::regclass AS relation_name, a.attname,
       pg_get_expr(ad.adbin, ad.adrelid, false) AS expression
FROM pg_attrdef ad
JOIN pg_attribute a ON a.attrelid = ad.adrelid AND a.attnum = ad.adnum
WHERE ad.adrelid IN (to_regclass('public.bookings'),
  to_regclass('public.admin_users'), to_regclass('public.booking_proposal_tokens'));

SELECT conrelid::regclass AS relation_name, conname,
       pg_get_constraintdef(oid, false) AS definition
FROM pg_constraint
WHERE conrelid IN (to_regclass('public.bookings'),
  to_regclass('public.admin_users'), to_regclass('public.booking_proposal_tokens'));

SELECT indexrelid::regclass AS index_name,
       pg_get_indexdef(indexrelid) AS definition
FROM pg_index
WHERE indrelid IN (to_regclass('public.bookings'),
  to_regclass('public.admin_users'), to_regclass('public.booking_proposal_tokens'));

SELECT tgrelid::regclass AS relation_name, tgname,
       pg_get_triggerdef(oid, false) AS definition
FROM pg_trigger
WHERE tgrelid IN (to_regclass('public.bookings'),
  to_regclass('public.admin_users'), to_regclass('public.booking_proposal_tokens'))
  AND NOT tgisinternal;

SELECT polrelid::regclass AS relation_name, polname,
       pg_get_expr(polqual, polrelid, false) AS using_expression,
       pg_get_expr(polwithcheck, polrelid, false) AS check_expression
FROM pg_policy
WHERE polrelid IN (to_regclass('public.bookings'),
  to_regclass('public.admin_users'), to_regclass('public.booking_proposal_tokens'));

SELECT p.oid, n.nspname, p.proname,
       pg_get_function_identity_arguments(p.oid) AS identity_arguments,
       pg_get_functiondef(p.oid) AS definition
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
  AND p.proname IN ('create_booking_request', 'guard_booking_approval',
    'prepare_booking_proposal_send', 'complete_booking_proposal_send',
    'respond_to_booking_proposal')
  AND p.prokind IN ('f', 'p');
```

Limitare agli schemi effettivi confermati da Q1. Ripetere per helper individuati con firma esatta. Per eventuali viste usare pg_get_viewdef soltanto sugli oggetti verificati e autorizzati. Per domini recuperare default e vincoli; per range/compositi/partizioni recuperare il DDL dedicato. Non dichiarare completo il pacchetto se restano categorie non estratte.

## Fonti tecniche

- [Funzioni informative e pg_get_* di PostgreSQL](https://www.postgresql.org/docs/current/functions-info.html).
- [Catalogo delle dipendenze pg_depend](https://www.postgresql.org/docs/current/catalog-pg-depend.html).
- [Catalogo delle policy pg_policy](https://www.postgresql.org/docs/current/catalog-pg-policy.html).

Le definizioni ottenute dai cataloghi sono ricostruzioni, non necessariamente il testo storico originale. Non assumere che un insieme di SELECT produca da solo un dump ripristinabile completo.
