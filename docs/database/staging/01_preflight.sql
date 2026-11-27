-- Solo progetto Supabase studio-martello-staging (vyzestfbjiuafvkbzpmr, eu-west-1).
-- Verificare il ref nella barra del SQL Editor prima di eseguire tutto il file.
BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog, public;
SET LOCAL statement_timeout = '15s';
DO $staging_preflight$
BEGIN
  IF current_user <> 'postgres' OR current_database() <> 'postgres'
     OR current_setting('server_version_num')::integer < 170000 THEN
    RAISE EXCEPTION 'Richiesta sessione postgres nel database postgres con PostgreSQL 17 o superiore';
  END IF;

  IF (SELECT count(*) FROM pg_roles
      WHERE rolname IN ('anon', 'authenticated', 'service_role', 'authenticator')) <> 4 THEN
    RAISE EXCEPTION 'Ruoli nativi Supabase mancanti';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('anon', 'authenticated') AND (rolsuper OR rolbypassrls))
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role' AND rolbypassrls)
     OR NOT pg_has_role('authenticator', 'anon', 'SET')
     OR NOT pg_has_role('authenticator', 'authenticated', 'SET')
     OR NOT pg_has_role('authenticator', 'service_role', 'SET')
     OR has_schema_privilege('anon', 'public', 'CREATE')
     OR has_schema_privilege('authenticated', 'public', 'CREATE') THEN
    RAISE EXCEPTION 'RLS o membership dei ruoli nativi differente dal contratto';
  END IF;

  IF to_regclass('auth.users') IS NULL OR to_regclass('auth.sessions') IS NULL
     OR to_regprocedure('auth.uid()') IS NULL OR to_regprocedure('auth.jwt()') IS NULL THEN
    RAISE EXCEPTION 'Oggetti Auth nativi mancanti';
  END IF;

  IF (SELECT count(*) FROM pg_attribute
      WHERE NOT attisdropped AND (
        (attrelid = 'auth.users'::regclass AND attname = 'id' AND atttypid = 'uuid'::regtype)
        OR (attrelid = 'auth.sessions'::regclass AND (
          (attname IN ('id', 'user_id') AND atttypid = 'uuid'::regtype)
          OR (attname = 'not_after' AND atttypid = 'timestamptz'::regtype))))) <> 4
     OR NOT EXISTS (
       SELECT 1 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid
       WHERE c.conrelid = 'auth.users'::regclass AND c.contype = 'p'
         AND a.attname = 'id' AND c.conkey = ARRAY[a.attnum])
     OR (SELECT prorettype FROM pg_proc WHERE oid = 'auth.uid()'::regprocedure) <> 'uuid'::regtype
     OR (SELECT prorettype FROM pg_proc WHERE oid = 'auth.jwt()'::regprocedure) <> 'jsonb'::regtype THEN
    RAISE EXCEPTION 'Firma o struttura delle dipendenze Auth inattesa';
  END IF;

  IF row_security_active('auth.sessions')
     OR NOT has_schema_privilege(current_user, 'auth', 'USAGE')
     OR NOT has_schema_privilege(current_user, 'public', 'CREATE')
     OR NOT has_column_privilege(current_user, 'auth.users', 'id', 'REFERENCES')
     OR NOT has_column_privilege(current_user, 'auth.sessions', 'id', 'SELECT')
     OR NOT has_column_privilege(current_user, 'auth.sessions', 'user_id', 'SELECT')
     OR NOT has_column_privilege(current_user, 'auth.sessions', 'not_after', 'SELECT')
     OR NOT has_function_privilege(current_user, 'auth.uid()', 'EXECUTE')
     OR NOT has_function_privilege(current_user, 'auth.jwt()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Privilegi sulle dipendenze Auth insufficienti; non alterare i ruoli di sistema';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_class WHERE relnamespace = 'public'::regnamespace
      AND relname IN ('admin_users', 'bookings', 'booking_proposal_tokens',
        'bookings_id_seq', 'booking_proposal_tokens_id_seq', 'admin_users_pkey',
        'bookings_pkey', 'bookings_no_confirmed_overlap', 'bookings_no_confirmed_travel_overlap',
        'booking_proposal_tokens_pkey', 'booking_proposal_tokens_token_hash_key', 'booking_proposal_one_active_token')
  ) OR EXISTS (
    SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace
      AND proname IN ('create_booking_request', 'guard_booking_approval',
        'prepare_booking_proposal_send', 'complete_booking_proposal_send', 'respond_to_booking_proposal',
        'guard_booking_insert', 'has_active_booking_admin_session', 'confirm_accepted_booking_proposal')
  ) THEN
    RAISE EXCEPTION 'Collisione di oggetti: usare esclusivamente uno staging applicativo vuoto';
  END IF;
END
$staging_preflight$;
SELECT 'STAGING_PREFLIGHT_OK' AS result,
       current_setting('server_version_num')::integer AS server_version_num,
       current_user AS migration_role;
ROLLBACK;
