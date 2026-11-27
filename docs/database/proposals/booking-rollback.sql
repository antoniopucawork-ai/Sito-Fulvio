-- Corpo del rollback. Eseguire nella stessa transazione del ripristino delle RPC.
-- Verificare prima che i nomi qui sotto appartengano alle candidate approvate.
DROP FUNCTION public.confirm_accepted_booking_proposal(bigint);

ALTER POLICY "Admin can read own membership" ON public.admin_users
  USING (user_id = (SELECT auth.uid() AS uid));
ALTER POLICY "Admins can read bookings" ON public.bookings
  USING (EXISTS (SELECT 1 FROM public.admin_users WHERE admin_users.user_id = (SELECT auth.uid() AS uid)));
ALTER POLICY "Admins can update bookings" ON public.bookings
  USING (EXISTS (SELECT 1 FROM public.admin_users WHERE admin_users.user_id = (SELECT auth.uid() AS uid)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.admin_users WHERE admin_users.user_id = (SELECT auth.uid() AS uid)));
DROP FUNCTION public.has_active_booking_admin_session();

DROP TRIGGER guard_booking_insert_trigger ON public.bookings;
DROP FUNCTION public.guard_booking_insert();

-- Ripristinare ora le RPC dallo snapshot revisionato, poi ricaricare PostgREST e chiudere la transazione.
