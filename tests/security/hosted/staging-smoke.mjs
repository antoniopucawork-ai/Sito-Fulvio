import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, chmodSync } from "node:fs";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";

const ref = "vyzestfbjiuafvkbzpmr";
const base = `https://${ref}.supabase.co`;
const [keyFile] = process.argv.slice(2);
assert.ok(keyFile, "Indicare il file privato delle sole chiavi staging");
const keys = JSON.parse(readFileSync(keyFile, "utf8"));
const anon = keys.find(key => key.name === "anon")?.api_key;
const service = keys.find(key => key.name === "service_role")?.api_key;
assert.ok(anon && service, "Chiavi legacy staging mancanti");
for (const key of [anon, service]) {
  const claims = JSON.parse(Buffer.from(key.split(".")[1], "base64url"));
  assert.equal(claims.ref, ref, "Chiave di un progetto diverso");
}
const directory = mkdtempSync(join(tmpdir(), "fulvio-hosted-fixtures-"));
chmodSync(directory, 0o700);
let passed = 0;
function ok(name, check) {
  assert.ok(check, name);
  passed++;
  console.log("PASS " + name);
}
async function api(path, token = service, method = "GET", body) {
  const url = new URL(path, base);
  assert.equal(url.origin, base);
  const response = await fetch(url, {
    method, redirect: "error", signal: AbortSignal.timeout(15000),
    headers: {
      apikey: anon, Authorization: `Bearer ${token}`,
      "Content-Type": "application/json", Prefer: "return=representation",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}
function noRows(result) {
  return [401, 403].includes(result.status) ||
    (result.status === 200 && Array.isArray(result.body) && result.body.length === 0);
}
async function identity() {
  const credentials = {
    email: `synthetic-${randomBytes(10).toString("hex")}@example.invalid`,
    password: randomBytes(24).toString("hex"),
  };
  const created = await api("/auth/v1/admin/users", service, "POST", { ...credentials, email_confirm: true });
  assert.equal(created.status, 200, "Creazione account sintetico");
  const login = async () => {
    const response = await api("/auth/v1/token?grant_type=password", anon, "POST", credentials);
    assert.equal(response.status, 200, "Login sintetico");
    return response.body.access_token;
  };
  return { credentials, id: created.body.id, login };
}
try {
  const admin = await identity();
  const user = await identity();
  assert.match(admin.id, /^[a-f0-9-]{36}$/);
  // SQL di sola fixture. Destinazione esatta, niente progetto collegato implicito.
  const sqlFile = join(directory, "membership.sql");
  writeFileSync(sqlFile, `BEGIN; INSERT INTO public.admin_users(user_id) VALUES ('${admin.id}'::uuid); COMMIT;`, { mode: 0o600 });
  const membership = spawnSync(resolve("node_modules/.bin/supabase"), [
    "db", "query", "--remote=" + ref, "--yes", "--file", sqlFile, "--output-format", "json",
  ], { encoding: "utf8", timeout: 35000,
    env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: "1", SUPABASE_API_MAX_RETRIES: "0" } });
  assert.equal(membership.status, 0, "Membership sintetica staging");
  const adminToken = await admin.login();
  const userToken = await user.login();
  const revokedToken = await admin.login();
  const logout = await api("/auth/v1/logout?scope=local", revokedToken, "POST", {});
  ok("Logout sessione sintetica", logout.status === 204);
  const claims = JSON.parse(Buffer.from(revokedToken.split(".")[1], "base64url"));
  ok("JWT revocato ancora temporalmente valido", claims.exp * 1000 > Date.now());

  const day = new Date(Date.now() + 70 * 86400000);
  while ([0, 6].includes(day.getUTCDay())) day.setUTCDate(day.getUTCDate() + 1);
  const date = day.toISOString().slice(0, 10);
  const ids = [];
  for (const type of ["video", "studio", "azienda"]) {
    const result = await api("/rest/v1/rpc/create_booking_request", service, "POST", {
      p_first_name: "Synthetic", p_last_name: "Fixture", p_email: "fixture@example.invalid",
      p_phone: "+3900000000", p_appointment_type: type, p_appointment_date: date, p_appointment_time: "09:00",
      p_company_name: type === "azienda" ? "Synthetic" : null,
      p_company_address: type === "azienda" ? "Synthetic test address" : null,
    });
    assert.equal(result.status, 200, "Creazione sintetica " + type);
    assert.ok(Number.isSafeInteger(result.body));
    ids.push(result.body);
  }
  const query = `/rest/v1/bookings?id=in.(${ids.join(",")})&select=id,status,duration_minutes,appointment_type,approved_by,approved_at`;
  const initial = await api(query);
  ok("Tre modalità pending con durate 30/60/60", initial.status === 200 &&
    initial.body.length === 3 && initial.body.every(row => row.status === "pending" &&
      row.duration_minutes === (row.appointment_type === "video" ? 30 : 60)));
  ok("RLS anonimo", noRows(await api(query, anon)));
  ok("RLS non amministratore", noRows(await api(query, userToken)));
  ok("RLS sessione revocata", noRows(await api(query, revokedToken)));
  const adminRead = await api(query, adminToken);
  ok("Admin attivo legge le fixture", adminRead.status === 200 && adminRead.body.length === 3);
  const promoted = await api("/rest/v1/admin_users", userToken, "POST", { user_id: user.id });
  ok("Autoattribuzione privilegi negata", [401, 403].includes(promoted.status));
  const outsider = await api(`/rest/v1/bookings?id=eq.${ids[0]}`, adminToken, "PATCH", { notes: "unauthorized-column" });
  ok("Grant UPDATE per colonna", [401, 403].includes(outsider.status));
  const unauthorised = await api(`/rest/v1/bookings?id=eq.${ids[0]}`, userToken, "PATCH", { status: "confirmed" });
  ok("Conferma non admin negata", noRows(unauthorised));
  const concurrent = await Promise.all(ids.slice(0, 2).map(id =>
    api(`/rest/v1/bookings?id=eq.${id}&status=eq.pending&select=id,status,approved_by,approved_at`,
      adminToken, "PATCH", { status: "confirmed", approved_by: user.id, approved_at: "2000-01-01T00:00:00Z" })));
  const winner = concurrent.find(result => result.status === 200 && result.body?.length === 1)?.body[0];
  ok("Concorrenza una sola conferma", !!winner &&
    concurrent.filter(result => result.status === 200 && result.body?.length === 1).length === 1 &&
    concurrent.filter(result => [400, 409].includes(result.status) && result.body?.code === "23P01").length === 1);
  ok("Approvatore falsificato sostituito", winner.approved_by === admin.id && !winner.approved_at.startsWith("2000"));
  const terminal = await api(`/rest/v1/bookings?id=eq.${winner.id}`, adminToken, "PATCH", { status: "pending" });
  ok("Esito definitivo immutabile", terminal.status === 400 && terminal.body?.code === "23514");
  const rejected = await api(`/rest/v1/bookings?id=eq.${ids[2]}&select=status,approved_by,approved_at`,
    adminToken, "PATCH", { status: "rejected", approved_by: user.id });
  ok("Rifiuto manuale senza approvazione", rejected.status === 200 &&
    rejected.body?.[0]?.status === "rejected" && rejected.body[0].approved_by === null && rejected.body[0].approved_at === null);
  const insert = await api("/rest/v1/bookings", service, "POST", {
    first_name: "Synthetic", last_name: "Fixture", email: "fixture@example.invalid", phone: "+3900000000",
    appointment_type: "video", appointment_date: date, appointment_time: "16:00", duration_minutes: 30, status: "confirmed",
  });
  ok("INSERT privilegiato già confermato negato", insert.status === 400 && insert.body?.code === "23514");
  writeFileSync(join(directory, "fixtures.json"), JSON.stringify({ base, admin, user, bookingIds: ids }), { mode: 0o600 });
  console.log(`Risultati hosted: ${passed} verifiche superate. Fixture private: ${directory}`);
} catch (error) {
  // Gli errori HTTP e Auth possono contenere payload. Non riportarli.
  console.error(`Collaudo staging interrotto dopo ${passed} pass. ` +
    (error instanceof assert.AssertionError ? error.message.split("\n")[0] : "Errore di trasporto o configurazione."));
  process.exitCode = 1;
}
