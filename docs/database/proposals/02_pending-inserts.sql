-- CANDIDATA DA REVISIONARE. Non applicata. Nessun BEGIN/COMMIT.
-- Nessuna modifica alle righe esistenti; INSERT nuovi solo pending e senza approvazione.
-- Preflight: il nome guard_booking_insert deve essere libero; CREATE fallisce se esiste.
-- La RPC esplicita NULL per l'approvazione, senza dipendere da default di colonna.

-- Preflight: nessuna sostituzione se la firma o il corpo è cambiato.
DO $preflight$
BEGIN
  IF to_regprocedure('public.guard_booking_insert()') IS NOT NULL
     OR EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.bookings'::regclass AND tgname = 'guard_booking_insert_trigger') THEN
    RAISE EXCEPTION 'Nome del guard INSERT già occupato: revisionare senza sovrascrivere';
  END IF;
  IF to_regprocedure('public.create_booking_request(text,text,text,text,text,date,time without time zone,text,text,text)') IS NULL OR md5(pg_get_functiondef(to_regprocedure('public.create_booking_request(text,text,text,text,text,date,time without time zone,text,text,text)'))) IS DISTINCT FROM '9c42bbae2e834e8cb44dfd9fb9bb9f03' THEN
    RAISE EXCEPTION 'Definizione diversa dallo snapshot: create_booking_request; revisionare prima di procedere';
  END IF;
END;
$preflight$;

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
    privacy_accepted_at,
    approved_by,
    approved_at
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
    now(),
    NULL,
    NULL
  )
  RETURNING id INTO new_booking_id;

  RETURN new_booking_id;
END;
$function$;

CREATE FUNCTION public.guard_booking_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.status IS DISTINCT FROM 'pending'
     OR NEW.approved_by IS NOT NULL
     OR NEW.approved_at IS NOT NULL THEN
    RAISE EXCEPTION 'Una nuova richiesta deve essere pending e senza approvazione'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_booking_insert() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guard_booking_insert() TO service_role;

CREATE TRIGGER guard_booking_insert_trigger
BEFORE INSERT ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.guard_booking_insert();
