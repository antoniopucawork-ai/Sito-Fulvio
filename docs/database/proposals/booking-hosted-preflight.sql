-- Inventario mirato. Facoltativo sul remoto, solo nella sessione autorizzata di Antonio.
-- Restituisce metadati e conteggi, senza ID cliente, JWT, token o valori di configurazione.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = public, pg_catalog;
SET LOCAL statement_timeout = '15s';

SELECT current_user AS migration_role,
       current_setting('server_version_num')::integer AS server_version_num,
       row_security_active('auth.sessions') AS migration_role_subject_to_auth_rls,
       row_security_active('public.admin_users') AS migration_role_subject_to_admin_rls;

SELECT rolname, rolsuper, rolinherit, rolbypassrls
FROM pg_roles
WHERE rolname IN ('postgres', 'authenticator', 'anon', 'authenticated', 'service_role', 'supabase_auth_admin')
ORDER BY rolname;

SELECT parent.rolname AS granted_role, member.rolname AS member,
       m.inherit_option, m.set_option, m.admin_option
FROM pg_auth_members m
JOIN pg_roles parent ON m.roleid = parent.oid
JOIN pg_roles member ON m.member = member.oid
WHERE member.rolname IN ('postgres', 'authenticator', 'anon', 'authenticated', 'service_role')
   OR parent.rolname IN ('postgres', 'authenticator', 'anon', 'authenticated', 'service_role')
ORDER BY 1, 2;

SELECT pg_get_userbyid(d.defaclrole) AS creator, n.nspname AS schema_name,
       d.defaclobjtype, d.defaclacl
FROM pg_default_acl d
LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
WHERE d.defaclrole = 'postgres'::regrole
  AND (d.defaclnamespace = 0 OR n.nspname = 'public')
  AND d.defaclobjtype IN ('f', 'r', 'S')
ORDER BY 2 NULLS FIRST, 3;

SELECT nspname, nspacl FROM pg_namespace WHERE nspname IN ('auth', 'public') ORDER BY 1;

SELECT a.attname, format_type(a.atttypid, a.atttypmod) AS data_type, a.attnotnull,
       has_column_privilege('postgres', a.attrelid, a.attnum, 'SELECT') AS postgres_select
FROM pg_attribute a
WHERE a.attrelid = 'auth.sessions'::regclass AND a.attname IN ('id', 'user_id', 'not_after')
  AND NOT a.attisdropped
ORDER BY 1;

SELECT p.oid::regprocedure AS signature, pg_get_function_result(p.oid) AS return_type,
       has_function_privilege('postgres', p.oid, 'EXECUTE') AS postgres_execute
FROM pg_proc p WHERE p.oid IN (to_regprocedure('auth.uid()'), to_regprocedure('auth.jwt()'))
ORDER BY 1;

SELECT c.oid::regclass AS relation, pg_get_userbyid(c.relowner) AS owner,
       c.relrowsecurity, c.relforcerowsecurity
FROM pg_class c WHERE c.oid IN ('public.admin_users'::regclass, 'public.bookings'::regclass,
                               'public.booking_proposal_tokens'::regclass, 'auth.sessions'::regclass)
ORDER BY 1;

SELECT tablename, policyname, roles, cmd, permissive, qual, with_check
FROM pg_policies
WHERE schemaname = 'public' AND tablename IN ('admin_users', 'bookings', 'booking_proposal_tokens')
ORDER BY 1, 2;

SELECT p.oid::regprocedure AS signature, pg_get_userbyid(p.proowner) AS owner,
       md5(pg_get_functiondef(p.oid)) AS definition_md5, p.proacl,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
       has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_execute
FROM pg_proc p WHERE p.oid IN (
  to_regprocedure('public.create_booking_request(text,text,text,text,text,date,time without time zone,text,text,text)'),
  to_regprocedure('public.prepare_booking_proposal_send(bigint,text)'),
  to_regprocedure('public.complete_booking_proposal_send(bigint,text,text)'),
  to_regprocedure('public.respond_to_booking_proposal(text,text)'),
  to_regprocedure('public.guard_booking_approval()'),
  to_regprocedure('public.guard_booking_insert()'),
  to_regprocedure('public.has_active_booking_admin_session()'),
  to_regprocedure('public.confirm_accepted_booking_proposal(bigint)')
)
ORDER BY 1;

SELECT t.tgname, t.tgenabled, pg_get_triggerdef(t.oid) AS definition
FROM pg_trigger t
WHERE t.tgrelid = 'public.bookings'::regclass AND NOT t.tgisinternal
ORDER BY 1;

SELECT a.attname
FROM pg_attribute a
WHERE a.attrelid = 'public.bookings'::regclass AND a.attnum > 0 AND NOT a.attisdropped
  AND has_column_privilege('authenticated', a.attrelid, a.attnum, 'UPDATE')
ORDER BY 1;

SELECT count(*) FILTER (WHERE status = 'pending' AND proposal_status = 'sending') AS sending,
       count(*) FILTER (WHERE status = 'pending' AND proposal_status IN ('draft', 'sent', 'accepted')
         AND (proposed_date IS NULL OR proposed_time IS NULL)) AS incomplete_proposals,
       count(*) FILTER (WHERE status = 'pending' AND proposal_status = 'accepted'
         AND proposed_date + proposed_time <= (statement_timestamp() AT TIME ZONE 'Europe/Rome')) AS accepted_past,
       count(*) FILTER (WHERE status = 'pending' AND (approved_by IS NOT NULL OR approved_at IS NOT NULL))
         AS pending_with_approval_metadata
FROM public.bookings;

ROLLBACK;
