-- Solo progetto Supabase studio-martello-staging (vyzestfbjiuafvkbzpmr, eu-west-1).
-- Verificare il ref nella barra del SQL Editor prima di eseguire tutto il file.
BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog, public;
SET LOCAL statement_timeout = '15s';
DO $staging_postflight$
DECLARE
  relations oid[] := ARRAY['public.admin_users'::regclass, 'public.bookings'::regclass,
                           'public.booking_proposal_tokens'::regclass];
  signature text;
  intended_role text;
  routine oid;
BEGIN
  IF (SELECT count(*) FROM pg_class WHERE oid = ANY(relations)
      AND relrowsecurity AND NOT relforcerowsecurity AND relowner = 'postgres'::regrole) <> 3
     OR (SELECT count(*) FROM pg_attribute WHERE attrelid = ANY(relations) AND attnum > 0 AND NOT attisdropped) <> 35
     OR (SELECT count(*) FROM pg_constraint WHERE conrelid = ANY(relations) AND convalidated) <> 18
     OR (SELECT count(*) FROM pg_index WHERE indrelid = ANY(relations) AND indisvalid) <> 7
     OR (SELECT count(*) FROM pg_policy WHERE polrelid = ANY(relations)) <> 3
     OR (SELECT count(*) FROM pg_trigger WHERE tgrelid = 'public.bookings'::regclass
         AND NOT tgisinternal AND tgenabled = 'O'
         AND tgname IN ('guard_booking_approval_trigger', 'guard_booking_insert_trigger')) <> 2 THEN
    RAISE EXCEPTION 'Catalogo applicativo inatteso: owner, RLS, colonne, vincoli, indici, policy o trigger';
  END IF;

  IF EXISTS (SELECT 1 FROM unnest(relations) AS r(oid)
       WHERE has_table_privilege('anon', r.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER')
          OR has_any_column_privilege('anon', r.oid, 'SELECT,INSERT,UPDATE')
          OR has_table_privilege('authenticated', r.oid, 'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER')
          OR has_any_column_privilege('authenticated', r.oid, 'INSERT'))
     OR NOT has_table_privilege('authenticated', 'public.admin_users', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.bookings', 'SELECT')
     OR has_any_column_privilege('authenticated', 'public.booking_proposal_tokens', 'SELECT,UPDATE')
     OR has_any_column_privilege('authenticated', 'public.admin_users', 'UPDATE')
     OR ARRAY(SELECT attname::text FROM pg_attribute WHERE attrelid = 'public.bookings'::regclass
              AND attnum > 0 AND NOT attisdropped
              AND has_column_privilege('authenticated', attrelid, attnum, 'UPDATE')
              ORDER BY attname::text) <> ARRAY['approved_at', 'approved_by', 'status', 'updated_at'] THEN
    RAISE EXCEPTION 'Grant effettivi di anon o authenticated fuori contratto';
  END IF;

  FOR signature, intended_role IN
    SELECT * FROM (VALUES
      ('public.create_booking_request(text,text,text,text,text,date,time without time zone,text,text,text)', 'service_role'),
      ('public.prepare_booking_proposal_send(bigint,text)', 'service_role'),
      ('public.complete_booking_proposal_send(bigint,text,text)', 'service_role'),
      ('public.respond_to_booking_proposal(text,text)', 'service_role'),
      ('public.has_active_booking_admin_session()', 'authenticated'),
      ('public.confirm_accepted_booking_proposal(bigint)', 'authenticated')
    ) AS contract(signature, intended_role)
  LOOP
    routine := to_regprocedure(signature);
    IF routine IS NULL OR NOT EXISTS (
      SELECT 1 FROM pg_proc p WHERE p.oid = routine AND p.proowner = 'postgres'::regrole
        AND p.prosecdef AND p.proconfig @> ARRAY['search_path=""']
        AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) AS acl
          WHERE acl.privilege_type = 'EXECUTE'
            AND acl.grantee NOT IN (p.proowner, intended_role::regrole))
    ) OR NOT has_function_privilege(intended_role, routine, 'EXECUTE')
      OR has_function_privilege('anon', routine, 'EXECUTE')
      OR has_function_privilege(CASE WHEN intended_role = 'service_role' THEN 'authenticated' ELSE 'service_role' END,
                                routine, 'EXECUTE') THEN
      RAISE EXCEPTION 'Proprietario, security definer o grant RPC inattesi: %', signature;
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM public.admin_users)
     OR EXISTS (SELECT 1 FROM public.bookings)
     OR EXISTS (SELECT 1 FROM public.booking_proposal_tokens) THEN
    RAISE EXCEPTION 'Atteso staging senza fixture al termine dell’inizializzazione';
  END IF;
END
$staging_postflight$;
SELECT 'STAGING_POSTFLIGHT_OK' AS result,
       3 AS tables, 35 AS columns, 18 AS constraints,
       7 AS indexes, 3 AS rls_policies, 2 AS application_triggers;
ROLLBACK;
