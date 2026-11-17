-- CANDIDATA DA REVISIONARE. Non applicata. Nessun BEGIN/COMMIT: usare una transazione esterna.
-- Cambia soltanto i tre confronti di proposal_status. CREATE OR REPLACE preserva le ACL esistenti.

-- Preflight: nessuna sostituzione se la firma o il corpo è cambiato.
DO $preflight$
BEGIN
  IF to_regprocedure('public.prepare_booking_proposal_send(bigint,text)') IS NULL OR md5(pg_get_functiondef(to_regprocedure('public.prepare_booking_proposal_send(bigint,text)'))) IS DISTINCT FROM 'e00d5bc95a1bb8828294f85c7c51dc46' THEN
    RAISE EXCEPTION 'Definizione diversa dallo snapshot: prepare_booking_proposal_send; revisionare prima di procedere';
  END IF;
  IF to_regprocedure('public.complete_booking_proposal_send(bigint,text,text)') IS NULL OR md5(pg_get_functiondef(to_regprocedure('public.complete_booking_proposal_send(bigint,text,text)'))) IS DISTINCT FROM 'd7f776653f6ba05a1b2e30e54ba4eb05' THEN
    RAISE EXCEPTION 'Definizione diversa dallo snapshot: complete_booking_proposal_send; revisionare prima di procedere';
  END IF;
  IF to_regprocedure('public.respond_to_booking_proposal(text,text)') IS NULL OR md5(pg_get_functiondef(to_regprocedure('public.respond_to_booking_proposal(text,text)'))) IS DISTINCT FROM 'f7ab727e22029e7e079ff2b461af16bb' THEN
    RAISE EXCEPTION 'Definizione diversa dallo snapshot: respond_to_booking_proposal; revisionare prima di procedere';
  END IF;
END;
$preflight$;

CREATE OR REPLACE FUNCTION public.prepare_booking_proposal_send(p_booking_id bigint, p_token_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  booking_record public.bookings%ROWTYPE;
  token_expiry timestamptz;
  appointment_at timestamptz;
BEGIN

  IF p_booking_id IS NULL
     OR p_booking_id <= 0
     OR p_token_hash IS NULL
     OR p_token_hash !~ '^[a-f0-9]{64}$'
  THEN
    RETURN jsonb_build_object('success', false);
  END IF;

  SELECT *
  INTO booking_record
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND
     OR booking_record.status <> 'pending'
     OR booking_record.proposal_status IS DISTINCT FROM 'draft'
     OR booking_record.proposed_date IS NULL
     OR booking_record.proposed_time IS NULL
     OR booking_record.email IS NULL
     OR btrim(booking_record.email) = ''
  THEN
    RETURN jsonb_build_object('success', false);
  END IF;

  appointment_at :=
    (
      booking_record.proposed_date +
      booking_record.proposed_time
    ) AT TIME ZONE 'Europe/Rome';

  token_expiry := LEAST(
    now() + interval '48 hours',
    appointment_at - interval '30 minutes'
  );

  IF token_expiry <= now() THEN
    RETURN jsonb_build_object('success', false);
  END IF;

  UPDATE public.booking_proposal_tokens
  SET revoked_at = now()
  WHERE booking_id = p_booking_id
    AND used_at IS NULL
    AND revoked_at IS NULL;

  INSERT INTO public.booking_proposal_tokens (
    booking_id,
    token_hash,
    proposed_date,
    proposed_time,
    expires_at
  )
  VALUES (
    p_booking_id,
    p_token_hash,
    booking_record.proposed_date,
    booking_record.proposed_time,
    token_expiry
  );

  UPDATE public.bookings
  SET
    proposal_status = 'sending',
    proposal_sent_at = NULL
  WHERE id = p_booking_id;

  RETURN jsonb_build_object(
    'success', true,
    'bookingId', p_booking_id,
    'email', booking_record.email,
    'firstName', booking_record.first_name,
    'proposedDate', booking_record.proposed_date,
    'proposedTime', booking_record.proposed_time,
    'proposalNote', booking_record.proposal_note,
    'expiresAt', token_expiry
  );

END;
$function$;


CREATE OR REPLACE FUNCTION public.complete_booking_proposal_send(p_booking_id bigint, p_token_hash text, p_outcome text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  current_booking record;
  current_token record;
BEGIN

  IF p_outcome NOT IN (
    'accepted_by_provider',
    'rejected_by_provider',
    'uncertain'
  )
  OR p_outcome IS NULL
  OR p_booking_id IS NULL
  OR p_token_hash IS NULL
  OR p_token_hash !~ '^[a-f0-9]{64}$'
  THEN
    RETURN jsonb_build_object('success', false);
  END IF;

  SELECT id, status, proposal_status
  INTO current_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND
     OR current_booking.status <> 'pending'
     OR current_booking.proposal_status IS DISTINCT FROM 'sending'
  THEN
    RETURN jsonb_build_object('success', false);
  END IF;

  SELECT id
  INTO current_token
  FROM public.booking_proposal_tokens
  WHERE booking_id = p_booking_id
    AND token_hash = p_token_hash
    AND used_at IS NULL
    AND revoked_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false);
  END IF;

  IF p_outcome = 'accepted_by_provider' THEN

    UPDATE public.bookings
    SET
      proposal_status = 'sent',
      proposal_sent_at = now()
    WHERE id = p_booking_id;

  ELSIF p_outcome = 'rejected_by_provider' THEN

    UPDATE public.booking_proposal_tokens
    SET revoked_at = now()
    WHERE id = current_token.id;

    UPDATE public.bookings
    SET
      proposal_status = 'draft',
      proposal_sent_at = NULL
    WHERE id = p_booking_id;

  END IF;

  -- Esito incerto: lasciamo 'sending'.
  -- Non rischiamo un nuovo invio automatico.

  RETURN jsonb_build_object(
    'success', true,
    'outcome', p_outcome
  );

END;
$function$;


CREATE OR REPLACE FUNCTION public.respond_to_booking_proposal(p_token_hash text, p_response text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE
  proposal_record record;

BEGIN

  -- Accetta soltanto hash SHA-256 e risposte previste.
  IF p_token_hash IS NULL
     OR p_token_hash !~ '^[a-f0-9]{64}$'
     OR p_response IS NULL
     OR p_response NOT IN ('accepted', 'declined')
  THEN
    RETURN jsonb_build_object('success', false);
  END IF;

  -- Blocca temporaneamente i record coinvolti
  -- per evitare risposte concorrenti.
  SELECT
    t.id AS token_id,
    t.booking_id,
    t.proposed_date AS token_date,
    t.proposed_time AS token_time,
    t.expires_at,
    t.used_at,
    t.revoked_at,
    b.status AS booking_status,
    b.proposal_status,
    b.proposed_date AS booking_date,
    b.proposed_time AS booking_time
  INTO proposal_record
  FROM public.booking_proposal_tokens AS t
  JOIN public.bookings AS b
    ON b.id = t.booking_id
  WHERE t.token_hash = p_token_hash
  FOR UPDATE OF t, b;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false);
  END IF;

  -- Il collegamento deve essere ancora valido.
  IF proposal_record.used_at IS NOT NULL
     OR proposal_record.revoked_at IS NOT NULL
     OR proposal_record.expires_at <= now()
     OR proposal_record.booking_status <> 'pending'
     OR proposal_record.proposal_status IS DISTINCT FROM 'sent'
     OR proposal_record.token_date
          IS DISTINCT FROM proposal_record.booking_date
     OR proposal_record.token_time
          IS DISTINCT FROM proposal_record.booking_time
  THEN
    RETURN jsonb_build_object('success', false);
  END IF;

  -- Registra soltanto la risposta.
  -- Lo stato della prenotazione resta pending.
  UPDATE public.bookings
  SET proposal_status = p_response
  WHERE id = proposal_record.booking_id;

  -- Il collegamento non può essere riutilizzato.
  UPDATE public.booking_proposal_tokens
  SET used_at = now()
  WHERE id = proposal_record.token_id;

  RETURN jsonb_build_object(
    'success', true,
    'proposal_status', p_response
  );

END;

$function$;
