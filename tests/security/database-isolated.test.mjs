import assert from "node:assert/strict";
import { before, beforeEach, test } from "node:test";
import { assertCannotSelfPromote } from "./helpers/self-promotion.mjs";

// Mai eseguito da npm test. Richiede consenso esplicito e Supabase su loopback.
// Usare soltanto utenti e prenotazioni fittizi di un ambiente sacrificabile.
const enabled = process.env.BOOKING_SECURITY_TEST_ISOLATED === "1";
let base;
let anonKey;
let userToken;
let adminToken;
let serviceKey;
let revokedToken;
let fixtureIds;
let userId;
let adminId;
let rejectedFixtureId;
let compromisedFixture = false;

const testClaims = (token) => {
  try {
    return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
  } catch {
    throw new Error("Fixture JWT non valida");
  }
};

const call = async (resource, token, { method = "GET", body } = {}) => {
  const response = await fetch(new URL(resource, base), {
    method,
    redirect: "error",
    headers: {
      apikey: anonKey,
      ...(token === anonKey ? {} : { Authorization: `Bearer ${token}` }),
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(10_000),
  });
  return { status: response.status, data: await response.json().catch(() => null) };
};
const fixtureQuery = (select = "id,status") => `/rest/v1/bookings?id=in.(${fixtureIds.join(",")})&select=${select}`;
const assertNoRows = ({ status, data }) => {
  assert.ok([200, 401, 403].includes(status), "Risposta inattesa nel controllo RLS");
  if (status === 200) assert.deepEqual(data, [], "RLS ha esposto righe riservate");
};
const assertPending = async () => {
  const result = await call(fixtureQuery(), serviceKey);
  assert.equal(result.status, 200, "Impossibile verificare le fixture");
  assert.equal(result.data.length, 2, "Fixture mancanti");
  assert.ok(result.data.every(row => row.status === "pending"), "Una richiesta non autorizzata ha modificato le fixture");
};

before(async () => {
  if (!enabled) return;
  const required = (name) => {
    const value = process.env[name];
    assert.ok(value, `Configurazione test mancante: ${name}`);
    return value;
  };
  base = new URL(required("BOOKING_TEST_SUPABASE_URL"));
  assert.ok(base.protocol === "http:" && ["127.0.0.1", "[::1]"].includes(base.hostname), "Sono ammessi soltanto endpoint HTTP su loopback");
  assert.ok(!base.username && !base.password && base.pathname === "/" && !base.search && !base.hash, "URL di test non ammessa");
  assert.equal(required("BOOKING_TEST_NO_EXTERNAL_EFFECTS"), "1", "Confermare l'assenza di integrazioni email/webhook reali nell'ambiente locale");
  anonKey = required("BOOKING_TEST_ANON_KEY");
  userToken = required("BOOKING_TEST_USER_TOKEN");
  adminToken = required("BOOKING_TEST_ADMIN_TOKEN");
  serviceKey = required("BOOKING_TEST_SERVICE_ROLE_KEY");
  revokedToken = process.env.BOOKING_TEST_REVOKED_TOKEN;
  fixtureIds = required("BOOKING_TEST_BOOKING_IDS").split(",").map(Number);
  assert.ok(fixtureIds.length === 2 && new Set(fixtureIds).size === 2 && fixtureIds.every(id => Number.isSafeInteger(id) && id > 0), "Servono due ID di fixture distinti");
  const user = await call("/auth/v1/user", userToken);
  const admin = await call("/auth/v1/user", adminToken);
  assert.equal(user.status, 200, "Utente di test non valido");
  assert.equal(admin.status, 200, "Admin di test non valido");
  userId = user.data.id;
  adminId = admin.data.id;
  assert.notEqual(userId, adminId, "Le due identità devono essere distinte");
  const membership = await call(`/rest/v1/admin_users?user_id=eq.${userId}&select=user_id`, serviceKey);
  assert.equal(membership.status, 200, "Impossibile verificare le fixture utente");
  assert.deepEqual(membership.data, [], "L'utente non admin possiede già il ruolo");
  const adminMembership = await call(`/rest/v1/admin_users?user_id=eq.${adminId}&select=user_id`, serviceKey);
  assert.equal(adminMembership.status, 200, "Impossibile verificare la fixture admin");
  assert.deepEqual(adminMembership.data, [{ user_id: adminId }], "La fixture admin non ha il ruolo richiesto");
  const fixture = await call(fixtureQuery("id,status,appointment_date,appointment_time,duration_minutes,appointment_type,proposal_status,proposed_date,proposed_time"), serviceKey);
  assert.equal(fixture.status, 200, "Fixture non leggibili dal servizio");
  assert.equal(fixture.data.length, 2, "Servono due prenotazioni fittizie");
  const [first, second] = fixture.data;
  for (const row of fixture.data) {
    assert.equal(row.status, "pending", "Fixture già utilizzata");
    assert.equal(row.proposal_status, null, "Le fixture non devono avere proposte");
    assert.equal(row.proposed_date, null);
    assert.equal(row.proposed_time, null);
  }
  for (const field of ["appointment_date", "appointment_time", "duration_minutes", "appointment_type"]) {
    assert.equal(first[field], second[field], "Le fixture devono competere per lo stesso slot");
  }
});

beforeEach((context) => {
  if (compromisedFixture) context.skip("Fixture compromessa: ricreare il solo ambiente sintetico");
});

const options = { skip: !enabled };
test("DB isolato: anonimo non legge prenotazioni", options, async () => {
  assertNoRows(await call(fixtureQuery(), anonKey));
});
test("DB isolato: non admin non legge prenotazioni", options, async () => {
  assertNoRows(await call(fixtureQuery(), userToken));
});
for (const role of ["anon", "non-admin"]) {
  test(`DB isolato: ${role} non modifica prenotazioni`, options, async () => {
    const result = await call(fixtureQuery(), role === "anon" ? anonKey : userToken, { method: "PATCH", body: { status: "rejected" } });
    assertNoRows(result);
    await assertPending();
  });
}
for (const role of ["anon", "non-admin"]) {
  for (const rpc of ["create_booking_request", "prepare_booking_proposal_send", "complete_booking_proposal_send", "respond_to_booking_proposal"]) {
    test(`DB isolato: ${role} non esegue ${rpc}`, options, async () => {
      const bodies = {
        create_booking_request: { p_first_name: "Security", p_last_name: "Fixture", p_email: "fixture@example.invalid", p_phone: "+3900000000", p_appointment_type: "video", p_appointment_date: "2030-01-08", p_appointment_time: "09:00" },
        prepare_booking_proposal_send: { p_booking_id: fixtureIds[0], p_token_hash: "a".repeat(64) },
        complete_booking_proposal_send: { p_booking_id: fixtureIds[0], p_token_hash: "a".repeat(64), p_outcome: "uncertain" },
        respond_to_booking_proposal: { p_token_hash: "a".repeat(64), p_response: "accepted" },
      };
      const response = await call(`/rest/v1/rpc/${rpc}`, role === "anon" ? anonKey : userToken, { method: "POST", body: bodies[rpc] });
      assert.ok([401, 403].includes(response.status), "RPC riservata non negata esplicitamente; verificare anche che la baseline sia completa");
    });
  }
}

test("DB isolato: admin non modifica colonne fuori contratto", options, async () => {
  const response = await call(fixtureQuery(), adminToken, { method: "PATCH", body: { notes: "attempted-column-write" } });
  assert.ok([401, 403].includes(response.status), "UPDATE di colonna non autorizzata consentito");
  await assertPending();
});

test("DB isolato: non admin non può attribuirsi il ruolo", options, async () => {
  try {
    await assertCannotSelfPromote({ call, userToken, serviceKey, userId });
  } catch (error) {
    compromisedFixture = true;
    throw error;
  }
});
test("DB isolato: amministratore autorizzato legge le fixture", options, async () => {
  const result = await call(fixtureQuery(), adminToken);
  assert.equal(result.status, 200);
  assert.equal(result.data.length, 2, "Admin privo di accesso alle fixture");
});
test("DB isolato: cliente non conferma autonomamente", options, async () => {
  assertNoRows(await call(fixtureQuery(), userToken, {
    method: "PATCH", body: { status: "confirmed", approved_by: adminId, approved_at: new Date().toISOString() },
  }));
  await assertPending();
});
test("DB isolato: token amministrativo revocato non legge le fixture", {
  skip: !enabled || !process.env.BOOKING_TEST_REVOKED_TOKEN,
}, async () => {
  // Deve essere revocato ma ancora entro exp: un JWT già scaduto darebbe un falso positivo.
  const claims = testClaims(revokedToken);
  assert.equal(claims.sub, adminId, "Il token revocato deve appartenere alla fixture admin");
  assert.ok(Number(claims.exp) * 1000 > Date.now(), "Il token revocato è già scaduto");
  assertNoRows(await call(fixtureQuery(), revokedToken));
});
test("DB isolato: token admin scaduto non accede", {
  skip: !enabled || !process.env.BOOKING_TEST_EXPIRED_TOKEN,
}, async () => {
  const token = process.env.BOOKING_TEST_EXPIRED_TOKEN;
  const claims = testClaims(token);
  assert.equal(claims.sub, adminId, "Il token scaduto deve appartenere alla fixture admin");
  assert.ok(Number(claims.exp) * 1000 < Date.now(), "La fixture JWT non è scaduta");
  const response = await call(fixtureQuery(), token);
  assert.ok([401, 403].includes(response.status), "Token scaduto non rifiutato");
});

test("DB isolato: due approvazioni concorrenti producono un solo confirmed", options, async () => {
  const results = await Promise.all(fixtureIds.map(id => call(`/rest/v1/bookings?id=eq.${id}&status=eq.pending&select=id,status,approved_by,approved_at`, adminToken, {
    method: "PATCH", body: { status: "confirmed", approved_by: userId, approved_at: "2000-01-01T00:00:00Z", updated_at: new Date().toISOString() },
  })));
  assert.equal(results.filter(result => result.status === 200 && result.data?.length === 1).length, 1, "Numero di approvazioni incompatibile con il vincolo");
  assert.equal(results.filter(result => [400, 409].includes(result.status) && result.data?.code === "23P01").length, 1, `Il conflitto deve essere gestito dal database (${results.map(({ status, data }) => status + ":" + (data?.code ?? "-")).join(", ")})`);
  const approved = results.find(result => result.status === 200 && result.data?.length === 1).data[0];
  assert.equal(approved.approved_by, adminId, "Il guard deve ignorare l'approvatore falsificato");
  assert.ok(Number.isFinite(Date.parse(approved.approved_at)), "Data di approvazione assente o non valida");
  assert.notEqual(new Date(approved.approved_at).getUTCFullYear(), 2000, "Data di approvazione falsificata conservata");
  const persisted = await call(fixtureQuery(), serviceKey);
  assert.equal(persisted.status, 200);
  assert.equal(persisted.data.filter(row => row.status === "confirmed").length, 1);
  rejectedFixtureId = persisted.data.find(row => row.status === "pending")?.id;
});

test("DB isolato: admin rifiuta e il guard azzera i dati di approvazione", options, async () => {
  assert.ok(rejectedFixtureId, "La prova concorrente deve lasciare una fixture pending");
  const response = await call(`/rest/v1/bookings?id=eq.${rejectedFixtureId}&status=eq.pending&select=id,status,approved_by,approved_at`, adminToken, {
    method: "PATCH", body: { status: "rejected", approved_by: userId, approved_at: "2000-01-01T00:00:00Z" },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(response.data, [{ id: rejectedFixtureId, status: "rejected", approved_by: null, approved_at: null }]);
});

test("DB isolato: gli esiti definitivi non sono riaperti con un UPDATE", options, async () => {
  for (const id of fixtureIds) {
    const response = await call(`/rest/v1/bookings?id=eq.${id}`, adminToken, { method: "PATCH", body: { status: "pending" } });
    assert.equal(response.status, 400);
    assert.equal(response.data?.code, "23514");
  }
});
