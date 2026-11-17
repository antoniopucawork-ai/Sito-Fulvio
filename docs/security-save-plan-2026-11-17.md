# Proposta di salvataggio — sessione di sicurezza 16/17 novembre 2026

Nessun git add, commit o push eseguito. Selezionare i file esplicitamente, senza git add . .

Titolo proposto: `fix: harden booking authorization and prepare isolated security checks`

Il commit comprende correzioni locali, test e proposte SQL non applicate. Le proposte rimangono in docs/database/proposals, fuori da supabase/migrations. Le note database precedenti sono conservate come documentazione storica, non come stato aggiornato.

Il test respond-booking-proposal.test.mjs e il relativo endpoint già esistente devono essere inclusi insieme: il primo dipende dal secondo, che è ancora non tracciato. Questo endpoint parziale non completa il flusso delle proposte e non invia email. Se si decide di rinviarne il versionamento, rinviare anche il test e rieseguire la suite selezionata. Non aggiungere invece l’helper email delle proposte, che non ha chiamanti.

## Codice operativo

- `netlify/functions/propose-booking.mjs`
- `netlify/functions/respond-booking-proposal.mjs`
- `src/components/Admin/adminBookingUtils.js`
- `src/pages/admin/BookingAdminPage.jsx`

## Test e harness

- `src/components/Admin/adminBookingUtils.test.js`
- `src/pages/admin/BookingAdminPage.test.jsx`
- `supabase/functions/_shared/verifyTurnstile.test.ts`
- `tests/backend/create-booking.test.mjs`
- `tests/backend/propose-booking.test.mjs`
- `tests/backend/respond-booking-proposal.test.mjs`
- `tests/backend/securityHarness.test.mjs`
- `tests/security/database-isolated.test.mjs`
- `tests/security/helpers/self-promotion.mjs`
- `tests/security/helpers/sql-isolation.mjs`
- `tests/security/run-sql-local.mjs`
- `tests/security/sql/proposal-authorization.test.sql`

## Proposte SQL e snapshot

- `docs/database/proposals/01_proposal-null-guards.sql`
- `docs/database/proposals/02_pending-inserts.sql`
- `docs/database/proposals/README.md`
- `docs/database/snapshots/2026-11-16-booking-functions.sql`

## Documentazione

- `docs/database/README.md`
- `docs/database/architecture.md`
- `docs/database/read-only-queries.md`
- `docs/database/refactoring-plan.md`
- `docs/database/security-test-checklist.md`
- `docs/database/sql-inventory.md`
- `docs/security-hardening-2026-11-16.md`
- `docs/security-release-prep-2026-11-16.md`
- `docs/security-save-plan-2026-11-17.md`
- `tests/security/README.md`

## Esclusi e preservati

- `deno.lock`
- `netlify/functions/_lib/bookingProposalEmails.mjs`
- `scripts/local-tests/test-email.mjs`
- `sistema-prenotazioni.zip`
- `src/components/Admin/AdminDashboard.backup`

Sono esclusi anche node_modules, dist, .netlify, .env*, credenziali e qualsiasi file delle copie temporanee. Non cancellare i file esclusi.

Verifica dipendenze: preparare un checkout temporaneo da git archive HEAD e sovrapporre soltanto questa selezione. Eseguire lì Vitest e build per dimostrare che i test non dipendono da backup o file locali esclusi. La suite SQL resta non collaudata fino alla disponibilità del DB locale e della baseline completa.
