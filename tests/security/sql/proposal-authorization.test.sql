-- SOLO SUPABASE LOCALE VUOTO CON SCHEMA REALE RIPRODOTTO, SENZA DATI REALI.
-- Il runner impone loopback; questo ulteriore marcatore è solo di sessione.
-- Le proposte candidate e tutte le fixture sono applicate dentro la transazione annullata.
BEGIN;
DO $test$
BEGIN
  IF current_setting('booking.security_test_isolated', true) IS DISTINCT FROM '1' THEN
    RAISE EXCEPTION 'Usare il runner SQL locale; nessuna operazione autorizzata';
  END IF;
  IF to_regprocedure('public.create_booking_request(text,text,text,text,text,date,time without time zone,text,text,text)') IS NULL
     OR to_regprocedure('public.guard_booking_approval()') IS NULL THEN
    RAISE EXCEPTION 'Baseline SQL reale mancante';
  END IF;
END;
$test$;

\if :apply_candidates
\ir ../../../docs/database/proposals/01_proposal-null-guards.sql
\ir ../../../docs/database/proposals/02_pending-inserts.sql
\endif

CREATE TEMP TABLE security_results (name text NOT NULL, passed boolean NOT NULL);
SELECT set_config('booking.security_test_candidate', :'apply_candidates', true);
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

DO $test$
<<security_test>>
DECLARE
  booking_id bigint;
  test_date date := (now() AT TIME ZONE 'Europe/Rome')::date + 30;
  token_hash text;
  result jsonb;
  actual_status text;
  actual_proposal text;
  is_consumed boolean;
  stage text;
  blocked boolean;
BEGIN
  WHILE extract(isodow FROM test_date) > 5 LOOP
    test_date := test_date + 1;
  END LOOP;

  IF current_setting('booking.security_test_candidate') = '1' THEN
    -- NULL deve essere rifiutato dalle tre RPC, senza cambiamenti di stato/token.
    FOREACH stage IN ARRAY ARRAY['prepare', 'complete', 'respond'] LOOP
      booking_id := public.create_booking_request(
        'Security', 'Fixture', 'fixture@example.invalid', '+3900000000',
        'video', test_date, '09:00', NULL, NULL, 'synthetic-security-test'
      );
      token_hash := md5('security-' || booking_id::text) || md5('token-' || booking_id::text);
      UPDATE public.bookings
        SET proposed_date = test_date, proposed_time = '10:00', proposal_status = NULL
        WHERE id = booking_id;

      IF stage <> 'prepare' THEN
        INSERT INTO public.booking_proposal_tokens
          (booking_id, token_hash, proposed_date, proposed_time, expires_at)
        VALUES (booking_id, token_hash, test_date, '10:00', now() + interval '1 hour');
      END IF;

      IF stage = 'prepare' THEN
        result := public.prepare_booking_proposal_send(booking_id, token_hash);
      ELSIF stage = 'complete' THEN
        result := public.complete_booking_proposal_send(booking_id, token_hash, 'accepted_by_provider');
      ELSE
        result := public.respond_to_booking_proposal(token_hash, 'accepted');
      END IF;
      SELECT status, proposal_status INTO actual_status, actual_proposal
        FROM public.bookings WHERE id = booking_id;
      INSERT INTO security_results VALUES (
        'null_' || stage,
        result->>'success' = 'false' AND actual_status = 'pending' AND actual_proposal IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM public.booking_proposal_tokens t
          WHERE t.booking_id = security_test.booking_id AND (stage = 'prepare' OR t.used_at IS NOT NULL)
        )
      );
    END LOOP;
  END IF;

  -- Il flusso ordinario deve continuare a funzionare e NON confermare la prenotazione.
  FOREACH stage IN ARRAY ARRAY['accepted', 'declined'] LOOP
    booking_id := public.create_booking_request(
      'Security', 'Fixture', 'fixture@example.invalid', '+3900000000',
      'video', test_date, '09:00', NULL, NULL, 'synthetic-security-test'
    );
    IF stage = 'accepted' THEN
      SELECT status = 'pending' AND approved_by IS NULL AND approved_at IS NULL
        INTO blocked FROM public.bookings WHERE id = booking_id;
      INSERT INTO security_results VALUES ('creation_starts_pending', blocked);
    END IF;
    token_hash := md5('security-' || booking_id::text) || md5('token-' || booking_id::text);
    UPDATE public.bookings
      SET proposed_date = test_date, proposed_time = '10:00', proposal_status = 'draft'
      WHERE id = booking_id;
    result := public.prepare_booking_proposal_send(booking_id, token_hash);
    INSERT INTO security_results VALUES ('normal_prepare_' || stage, result->>'success' = 'true');
    result := public.complete_booking_proposal_send(booking_id, token_hash, 'accepted_by_provider');
    INSERT INTO security_results VALUES ('normal_complete_' || stage, result->>'success' = 'true');
    result := public.respond_to_booking_proposal(token_hash, stage);
    SELECT status, proposal_status INTO actual_status, actual_proposal
      FROM public.bookings WHERE id = booking_id;
    SELECT used_at IS NOT NULL INTO is_consumed
      FROM public.booking_proposal_tokens WHERE booking_proposal_tokens.token_hash = security_test.token_hash;
    INSERT INTO security_results VALUES (
      'normal_respond_' || stage,
      result->>'success' = 'true' AND actual_status = 'pending'
      AND actual_proposal = stage AND is_consumed
    );
    result := public.respond_to_booking_proposal(token_hash, stage);
    INSERT INTO security_results VALUES ('token_reuse_' || stage, result->>'success' = 'false');
  END LOOP;

  -- I token scaduti e revocati non devono essere consumati.
  FOREACH stage IN ARRAY ARRAY['expired', 'revoked'] LOOP
    booking_id := public.create_booking_request(
      'Security', 'Fixture', 'fixture@example.invalid', '+3900000000',
      'video', test_date, '09:00', NULL, NULL, 'synthetic-security-test'
    );
    token_hash := md5('security-' || booking_id::text) || md5('token-' || booking_id::text);
    UPDATE public.bookings
      SET proposed_date = test_date, proposed_time = '10:00', proposal_status = 'sent'
      WHERE id = booking_id;
    INSERT INTO public.booking_proposal_tokens
      (booking_id, token_hash, proposed_date, proposed_time, expires_at, revoked_at)
    VALUES (
      booking_id, token_hash, test_date, '10:00',
      CASE WHEN stage = 'expired' THEN now() - interval '1 minute' ELSE now() + interval '1 hour' END,
      CASE WHEN stage = 'revoked' THEN now() ELSE NULL END
    );
    result := public.respond_to_booking_proposal(token_hash, 'accepted');
    INSERT INTO security_results VALUES ('token_' || stage, result->>'success' = 'false');
  END LOOP;

  IF current_setting('booking.security_test_candidate') = '1' THEN
    -- Anche un INSERT privilegiato non deve poter creare stati già definitivi.
    FOREACH stage IN ARRAY ARRAY['confirmed', 'rejected', 'cancelled'] LOOP
      blocked := false;
      BEGIN
        INSERT INTO public.bookings (
          first_name, last_name, email, phone, appointment_type,
          appointment_date, appointment_time, duration_minutes, status, privacy_accepted_at
        ) VALUES (
          'Security', 'Fixture', 'fixture@example.invalid', '+3900000000', 'video',
          test_date, '12:00', 30, stage, now()
        );
      EXCEPTION WHEN check_violation THEN
        blocked := true;
      END;
      INSERT INTO security_results VALUES ('insert_' || stage || '_denied', blocked);
    END LOOP;

    blocked := false;
    BEGIN
      INSERT INTO public.bookings (
        first_name, last_name, email, phone, appointment_type,
        appointment_date, appointment_time, duration_minutes, status, privacy_accepted_at, approved_at
      ) VALUES (
        'Security', 'Fixture', 'fixture@example.invalid', '+3900000000', 'video',
        test_date, '12:00', 30, 'pending', now(), now()
      );
    EXCEPTION WHEN check_violation THEN
      blocked := true;
    END;
    INSERT INTO security_results VALUES ('insert_approval_metadata_denied', blocked);
  END IF;

  -- Il normale UPDATE finale senza identità admin deve restare vietato.
  blocked := false;
  BEGIN
    UPDATE public.bookings SET status = 'confirmed' WHERE id = booking_id;
  EXCEPTION WHEN insufficient_privilege THEN
    blocked := true;
  END;
  INSERT INTO security_results VALUES ('confirmation_without_admin_denied', blocked);
END;
$test$;

SELECT name || '|' || CASE WHEN passed THEN 'true' ELSE 'false' END
FROM security_results ORDER BY name;
DO $test$
BEGIN
  IF EXISTS (SELECT 1 FROM security_results WHERE NOT passed) THEN
    RAISE EXCEPTION 'Regressione nel contratto di sicurezza';
  END IF;
END;
$test$;
ROLLBACK;
