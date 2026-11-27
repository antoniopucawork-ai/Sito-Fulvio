import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
const config = process.argv[2];
assert.ok(config, "Indicare il file compose.env generato da prepare.mjs");
const verify = spawnSync(process.execPath, ["tests/security/local/verify.mjs", config], { stdio: "inherit" });
assert.equal(verify.status, 0, "Isolamento dello stack non verificato");
const env = parseEnv(readFileSync(config, "utf8"));
const base = env.BOOKING_TEST_SUPABASE_URL;
assert.equal(base, "http://127.0.0.1:55421");
assert.match(env.COMPOSE_PROJECT_NAME, /^fulvio-security-[a-z0-9]+$/);

async function api(path, token, data, expected = 200) {
  const response = await fetch(base + path, {
    method: data === undefined ? "GET" : "POST",
    redirect: "error",
    headers: { apikey: env.BOOKING_TEST_ANON_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, expected, `HTTP ${path}`);
  return response.status === 204 ? null : response.json();
}

const service = env.BOOKING_TEST_SERVICE_ROLE_KEY;
async function identity() {
  const email = `synthetic-${randomBytes(8).toString("hex")}@example.invalid`;
  const password = randomBytes(18).toString("hex");
  const user = await api("/auth/v1/admin/users", service, { email, password, email_confirm: true });
  const login = () => api("/auth/v1/token?grant_type=password", env.BOOKING_TEST_ANON_KEY, { email, password });
  return { id: user.id, login };
}
const admin = await identity();
const user = await identity();
assert.match(admin.id, /^[a-f0-9-]{36}$/);
const db = (sql) => spawnSync("docker", ["compose", "--project-name", env.COMPOSE_PROJECT_NAME, "--env-file", config, "-f", "tests/security/local/compose.yaml",
  "exec", "-T", "db", "psql", "-X", "-w", "--host=/var/run/postgresql", "-U", "postgres", "-d", "postgres", "-At", "-v", "ON_ERROR_STOP=1"], { input: sql, encoding: "utf8" });
assert.equal(db(`INSERT INTO public.admin_users(user_id) VALUES ('${admin.id}');`).status, 0, "Admin sintetico");
const { access_token: adminToken } = await admin.login();
const { access_token: userToken } = await user.login();
const { access_token: revokedToken } = await admin.login();
const decode = (token) => JSON.parse(Buffer.from(token.split(".")[1], "base64url"));
const revoked = decode(revokedToken);
assert.notEqual(revoked.session_id, decode(adminToken).session_id);
assert.match(revoked.session_id, /^[a-f0-9-]{36}$/);
await api("/auth/v1/logout?scope=local", revokedToken, {}, 204);
const session = db(`SELECT count(*) FROM auth.sessions WHERE id='${revoked.session_id}';`);
assert.equal(session.status, 0);
assert.equal(session.stdout.trim(), "0", "La sessione non è stata revocata da Auth");
const expiredClaims = { ...decode(adminToken), iat: Math.floor(Date.now() / 1000) - 7200, exp: Math.floor(Date.now() / 1000) - 3600 };
const unsigned = adminToken.split(".")[0] + "." + Buffer.from(JSON.stringify(expiredClaims)).toString("base64url");
const expiredToken = unsigned + "." + createHmac("sha256", env.FULVIO_LOCAL_JWT_SECRET).update(unsigned).digest("base64url");
const availableDate = db(`
  SELECT candidate::date
  FROM generate_series(current_date + interval '35 days', current_date + interval '180 days', interval '1 day') candidate
  WHERE extract(isodow FROM candidate) BETWEEN 1 AND 5
    AND NOT EXISTS (SELECT 1 FROM public.bookings WHERE appointment_date = candidate::date)
  ORDER BY candidate
  LIMIT 1;
`);
assert.equal(availableDate.status, 0, "Impossibile individuare il giorno sintetico");
const date = availableDate.stdout.trim();
assert.match(date, /^\d{4}-\d{2}-\d{2}$/, "Nessun giorno di collaudo disponibile");
const booking = (name) => api("/rest/v1/rpc/create_booking_request", service, {
  p_first_name: name, p_last_name: "Fixture", p_email: "synthetic@example.invalid", p_phone: "+3900000000",
  p_appointment_type: "video", p_appointment_date: date, p_appointment_time: "09:00",
});
const fixtureIds = [await booking("Prima"), await booking("Seconda")];
const result = spawnSync(process.execPath, ["--test", "tests/security/database-isolated.test.mjs"], {
  stdio: "inherit", env: { ...process.env, ...env, BOOKING_SECURITY_TEST_ISOLATED: "1",
    BOOKING_TEST_NO_EXTERNAL_EFFECTS: "1", BOOKING_TEST_BOOKING_IDS: fixtureIds.join(","),
    BOOKING_TEST_USER_TOKEN: userToken, BOOKING_TEST_ADMIN_TOKEN: adminToken,
    BOOKING_TEST_REVOKED_TOKEN: revokedToken, BOOKING_TEST_EXPIRED_TOKEN: expiredToken },
});
process.exitCode = result.status ?? 1;
