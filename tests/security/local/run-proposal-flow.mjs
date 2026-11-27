import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import propose from "../../../netlify/functions/propose-booking.mjs";
import respond from "../../../netlify/functions/respond-booking-proposal.mjs";
import getAvailability from "../../../netlify/functions/get-availability.mjs";

const config = process.argv[2];
assert.ok(config, "Indicare il file compose.env generato da prepare.mjs");
const verified = spawnSync(process.execPath, ["tests/security/local/verify.mjs", config], { stdio: "inherit" });
assert.equal(verified.status, 0, "Isolamento dello stack non verificato");
const env = parseEnv(readFileSync(config, "utf8"));
const base = env.BOOKING_TEST_SUPABASE_URL;
assert.equal(base, "http://127.0.0.1:55421");
assert.match(env.COMPOSE_PROJECT_NAME, /^fulvio-security-[a-z0-9]+$/);
const realFetch = globalThis.fetch;
let emailCount = 0;
let token;
let providerStatus = 200;
globalThis.fetch = (input, options = {}) => {
  const url = new URL(input);
  if (url.href === "https://api.resend.com/emails") {
    emailCount++;
    const message = JSON.parse(options.body);
    assert.deepEqual(message.to, ["delivered+fixture@resend.dev"]);
    token = message.text.match(/\/prenotazioni\/proposta#token=([a-f0-9]{64})/)?.[1];
    assert.ok(token, "Il link non contiene un frammento valido");
    return Promise.resolve(providerStatus === 200 ? Response.json({ id: "synthetic-only" }) : new Response(null, { status: providerStatus }));
  }
  assert.equal(url.origin, base, "Destinazione esterna al collaudo");
  return realFetch(input, { ...options, redirect: "error" });
};

const key = env.BOOKING_TEST_SERVICE_ROLE_KEY;
Object.assign(process.env, {
  SUPABASE_URL: base, SUPABASE_SERVICE_ROLE_KEY: key,
  SUPABASE_PUBLISHABLE_KEY: env.BOOKING_TEST_ANON_KEY,
  BOOKING_PROPOSAL_EMAIL_MODE: "test", BOOKING_PROPOSAL_PUBLIC_ORIGIN: base,
  BOOKING_PROPOSAL_TEST_EMAIL: "delivered+fixture@resend.dev", BOOKING_SENDER_EMAIL: "sender@example.invalid",
  RESEND_API_KEY: "synthetic-not-a-credential",
});
async function api(path, bearer = key, body, status = 200) {
  const result = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: { apikey: key, Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  assert.equal(result.status, status, path);
  return result.json();
}
const suffix = randomBytes(6).toString("hex");
const credentials = { email: `flow-${suffix}@example.invalid`, password: randomBytes(20).toString("hex") };
const { id } = await api("/auth/v1/admin/users", key, { ...credentials, email_confirm: true });
assert.match(id, /^[a-f0-9-]{36}$/);
const db = (sql) => spawnSync("docker", ["compose", "--project-name", env.COMPOSE_PROJECT_NAME, "--env-file", config, "-f", "tests/security/local/compose.yaml",
  "exec", "-T", "db", "psql", "-X", "-w", "--host=/var/run/postgresql", "-U", "postgres", "-d", "postgres", "-At", "-v", "ON_ERROR_STOP=1"], { input: sql, encoding: "utf8" });
assert.equal(db(`INSERT INTO public.admin_users VALUES ('${id}');`).status, 0);
const { access_token: admin } = await api("/auth/v1/token?grant_type=password", key, credentials);

const availableDate = db(`
  SELECT candidate::date
  FROM generate_series(current_date + interval '63 days', current_date + interval '180 days', interval '1 day') candidate
  WHERE extract(isodow FROM candidate) BETWEEN 1 AND 5
    AND NOT EXISTS (SELECT 1 FROM public.bookings WHERE appointment_date = candidate::date)
  ORDER BY candidate
  LIMIT 1;
`);
assert.equal(availableDate.status, 0, "Impossibile individuare il giorno sintetico");
const date = availableDate.stdout.trim();
assert.match(date, /^\d{4}-\d{2}-\d{2}$/, "Nessun giorno di collaudo disponibile");
const newBooking = () => api("/rest/v1/rpc/create_booking_request", key, {
  p_first_name: "Fixture", p_last_name: "Proposta", p_email: "flow@example.invalid",
  p_phone: "+3900000000", p_appointment_type: "video", p_appointment_date: date, p_appointment_time: "09:00",
});
const post = (handler, body) => handler(new Request(base, {
  method: "POST", headers: { Authorization: `Bearer ${admin}`, "Content-Type": "application/json" },
  body: JSON.stringify(body),
}));
const state = async (bookingId) => (await api(`/rest/v1/bookings?id=eq.${bookingId}&select=status,proposal_status,appointment_time,approved_by`))[0];

for (const [decision, proposedTime] of [["accepted", "10:00"], ["declined", "11:00"]]) {
  const bookingId = await newBooking();
  assert.equal((await post(propose, { bookingId, proposedDate: date, proposedTime })).status, 200);
  assert.equal((await state(bookingId)).proposal_status, "draft");
  assert.equal((await post(propose, { action: "send", bookingId })).status, 200);
  assert.equal((await state(bookingId)).proposal_status, "sent");
  assert.equal((await post(respond, { token, response: decision })).status, 200);
  assert.equal((await state(bookingId)).proposal_status, decision);
  assert.equal((await state(bookingId)).status, "pending");
  if (decision === "accepted") {
    const confirmed = await api("/rest/v1/rpc/confirm_accepted_booking_proposal", admin, { p_booking_id: bookingId });
    assert.equal(confirmed.id, bookingId);
    assert.deepEqual(await state(bookingId), {
      status: "confirmed", proposal_status: null, appointment_time: "10:00:00", approved_by: id,
    });
    const availability = await getAvailability(new Request(`${base}/?date=${date}&type=video`));
    assert.equal(availability.status, 200);
    assert.ok(!(await availability.json()).availableSlots.includes("10:00"));
  }
  console.log(`Flusso ${decision}: superato`);
}
for (const [status, expectedState] of [[422, "draft"], [503, "sending"]]) {
  const bookingId = await newBooking();
  assert.equal((await post(propose, { bookingId, proposedDate: date, proposedTime: "15:30" })).status, 200);
  providerStatus = status;
  assert.equal((await post(propose, { action: "send", bookingId })).status, 502);
  assert.equal((await state(bookingId)).proposal_status, expectedState);
  if (expectedState === "sending") {
    assert.equal((await post(propose, { action: "send", bookingId })).status, 409);
  }
  console.log(`Flusso provider HTTP ${status}: superato`);
}
assert.equal(emailCount, 4, "Numero di chiamate al provider simulato inatteso");
