-- Candidata. Eseguire in una transazione dopo verifica Auth e privilegi del proprietario.
DO $preflight$
BEGIN
  IF current_setting('server_version_num')::integer < 160000
     OR current_user <> 'postgres'
     OR row_security_active('auth.sessions')
     OR row_security_active('public.admin_users')
     OR NOT has_column_privilege(current_user, 'auth.sessions', 'id', 'SELECT')
     OR NOT has_column_privilege(current_user, 'auth.sessions', 'user_id', 'SELECT')
     OR NOT has_column_privilege(current_user, 'auth.sessions', 'not_after', 'SELECT') THEN
    RAISE EXCEPTION 'Versione, accesso RLS o privilegi Auth diversi dal contratto atteso';
  END IF;
END;
$preflight$;

CREATE FUNCTION public.has_active_booking_admin_session()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM auth.sessions AS session
    JOIN public.admin_users AS admin ON admin.user_id = session.user_id
    WHERE session.user_id = auth.uid()
      AND session.id = CASE
        WHEN pg_input_is_valid(auth.jwt() ->> 'session_id', 'uuid')
        THEN (auth.jwt() ->> 'session_id')::uuid
      END
      AND (session.not_after IS NULL OR session.not_after > statement_timestamp())
  );
$function$;

REVOKE ALL ON FUNCTION public.has_active_booking_admin_session()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_active_booking_admin_session() TO authenticated;

ALTER POLICY "Admin can read own membership" ON public.admin_users
  USING (user_id = (SELECT auth.uid()) AND (SELECT public.has_active_booking_admin_session()));
ALTER POLICY "Admins can read bookings" ON public.bookings
  USING ((SELECT public.has_active_booking_admin_session()));
ALTER POLICY "Admins can update bookings" ON public.bookings
  USING ((SELECT public.has_active_booking_admin_session()))
  WITH CHECK ((SELECT public.has_active_booking_admin_session()));
