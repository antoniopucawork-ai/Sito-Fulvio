-- Definizioni fornite dal proprietario dopo lettura del database reale, 16 novembre 2026.
-- Snapshot delle sole funzioni, NON baseline dello schema e NON migrazione da applicare.
-- ACL: postgres=X/postgres, service_role=X/postgres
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
     OR current_booking.proposal_status <> 'sending'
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


-- ACL: postgres=X/postgres, service_role=X/postgres
CREATE OR REPLACE FUNCTION public.create_booking_request(p_first_name text, p_last_name text, p_email text, p_phone text, p_appointment_type text, p_appointment_date date, p_appointment_time time without time zone, p_company_name text DEFAULT NULL::text, p_company_address text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  new_booking_id bigint;
  booking_duration integer;
  start_minutes integer;
  valid_slot boolean := false;
  period_start integer;
  period_end integer;
  slot integer;
BEGIN

  -- Controllo dati obbligatori
  IF p_first_name IS NULL
     OR length(btrim(p_first_name)) NOT BETWEEN 1 AND 80
     OR p_last_name IS NULL
     OR length(btrim(p_last_name)) NOT BETWEEN 1 AND 80
     OR p_email IS NULL
     OR length(btrim(p_email)) NOT BETWEEN 3 AND 254
     OR p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     OR p_phone IS NULL
     OR length(btrim(p_phone)) NOT BETWEEN 6 AND 30
     OR p_phone !~ '^\+?[0-9 ().-]{6,30}$'
  THEN
    RAISE EXCEPTION 'Dati personali non validi';
  END IF;

  -- Modalità e durata
  IF p_appointment_type NOT IN ('video', 'studio', 'azienda')
     OR p_appointment_type IS NULL
  THEN
    RAISE EXCEPTION 'Modalità non valida';
  END IF;

  booking_duration :=
    CASE WHEN p_appointment_type = 'video' THEN 30 ELSE 60 END;

  -- Dati azienda
  IF p_appointment_type = 'azienda'
     AND (
       p_company_name IS NULL
       OR length(btrim(p_company_name)) NOT BETWEEN 1 AND 120
       OR p_company_address IS NULL
       OR length(btrim(p_company_address)) NOT BETWEEN 1 AND 250
     )
  THEN
    RAISE EXCEPTION 'Dati aziendali mancanti';
  END IF;

  -- Data e ora future
  IF p_appointment_date IS NULL
     OR p_appointment_time IS NULL
     OR (p_appointment_date + p_appointment_time)
        <= (now() AT TIME ZONE 'Europe/Rome')
  THEN
    RAISE EXCEPTION 'Data o ora non valida';
  END IF;

  -- Solo lunedì-venerdì
  IF extract(isodow FROM p_appointment_date) NOT BETWEEN 1 AND 5 THEN
    RAISE EXCEPTION 'Giorno non disponibile';
  END IF;

  -- Slot consentiti
  start_minutes :=
    extract(hour FROM p_appointment_time)::integer * 60
    + extract(minute FROM p_appointment_time)::integer;

  IF extract(second FROM p_appointment_time) <> 0 THEN
    RAISE EXCEPTION 'Orario non valido';
  END IF;

  FOR period_start, period_end IN
    SELECT 540, 780
    UNION ALL
    SELECT 870, 1110
  LOOP
    slot := period_start;

    WHILE slot + booking_duration <= period_end LOOP
      IF slot = start_minutes THEN
        valid_slot := true;
      END IF;

      slot := slot + booking_duration;
    END LOOP;
  END LOOP;

  IF NOT valid_slot THEN
    RAISE EXCEPTION 'Orario non disponibile';
  END IF;

  -- Salvataggio richiesta
  INSERT INTO public.bookings (
    first_name,
    last_name,
    email,
    phone,
    appointment_type,
    appointment_date,
    appointment_time,
    duration_minutes,
    company_name,
    company_address,
    notes,
    status,
    privacy_accepted_at
  )
  VALUES (
    btrim(p_first_name),
    btrim(p_last_name),
    lower(btrim(p_email)),
    btrim(p_phone),
    p_appointment_type,
    p_appointment_date,
    p_appointment_time,
    booking_duration,
    CASE WHEN p_appointment_type = 'azienda'
      THEN btrim(p_company_name) ELSE NULL END,
    CASE WHEN p_appointment_type = 'azienda'
      THEN btrim(p_company_address) ELSE NULL END,
    left(btrim(coalesce(p_notes, '')), 500),
    'pending',
    now()
  )
  RETURNING id INTO new_booking_id;

  RETURN new_booking_id;
END;
$function$;


-- ACL: =X/postgres, postgres=X/postgres
CREATE OR REPLACE FUNCTION public.guard_booking_approval()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  current_admin uuid;
BEGIN
  -- Le prenotazioni con stato definitivo
  -- non possono essere modificate.
  IF OLD.status <> 'pending' THEN
    RAISE EXCEPTION 'Prenotazione non più modificabile'
      USING ERRCODE = '23514';
  END IF;

  -- Una richiesta ancora pending può ricevere
  -- aggiornamenti di proposta, ma non può
  -- falsificare i dati di approvazione.
  IF NEW.status = 'pending' THEN

    IF NEW.approved_by IS DISTINCT FROM OLD.approved_by
       OR NEW.approved_at IS DISTINCT FROM OLD.approved_at THEN
      RAISE EXCEPTION 'Dati di approvazione non modificabili'
        USING ERRCODE = '23514';
    END IF;

  ELSIF NEW.status IN ('confirmed', 'rejected') THEN

    current_admin := auth.uid();

    IF current_admin IS NULL OR NOT EXISTS (
      SELECT 1
      FROM public.admin_users
      WHERE user_id = current_admin
    ) THEN
      RAISE EXCEPTION 'Amministratore non autorizzato'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.status = 'confirmed' THEN
      NEW.approved_by := current_admin;
      NEW.approved_at := now();
    ELSE
      NEW.approved_by := NULL;
      NEW.approved_at := NULL;
    END IF;

  ELSE
    RAISE EXCEPTION 'Transizione di stato non consentita'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := now();

  RETURN NEW;
END;
$function$;


-- ACL: postgres=X/postgres, service_role=X/postgres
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
     OR booking_record.proposal_status <> 'draft'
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


-- ACL: postgres=X/postgres, service_role=X/postgres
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
     OR proposal_record.proposal_status <> 'sent'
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
