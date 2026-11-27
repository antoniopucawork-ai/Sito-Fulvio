-- Candidata successiva alla 03. La risposta del cliente lascia la richiesta pending.
CREATE FUNCTION public.confirm_accepted_booking_proposal(p_booking_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  confirmed_id bigint;
BEGIN
  IF NOT public.has_active_booking_admin_session() THEN
    RAISE EXCEPTION 'Amministratore non autorizzato' USING ERRCODE = '42501';
  END IF;

  UPDATE public.bookings
  SET appointment_date = proposed_date,
      appointment_time = proposed_time,
      proposed_date = NULL,
      proposed_time = NULL,
      proposal_note = NULL,
      proposal_sent_at = NULL,
      proposal_status = NULL,
      status = 'confirmed'
  WHERE id = p_booking_id
    AND status = 'pending'
    AND proposal_status = 'accepted'
    AND proposed_date + proposed_time > (now() AT TIME ZONE 'Europe/Rome')
  RETURNING id INTO confirmed_id;

  RETURN jsonb_build_object('id', confirmed_id, 'status', CASE WHEN confirmed_id IS NOT NULL THEN 'confirmed' END);
END;
$function$;

REVOKE ALL ON FUNCTION public.confirm_accepted_booking_proposal(bigint)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.confirm_accepted_booking_proposal(bigint) TO authenticated;
