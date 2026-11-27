import { createHmac, randomBytes } from "node:crypto";
import { mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

// Nessun input esterno. Ogni esecuzione genera credenziali esclusivamente locali.
const directory = await mkdtemp(join(tmpdir(), "fulvio-booking-security-"));
const jwtSecret = randomBytes(32).toString("hex");

function makeJwt(role) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const unsigned = [
    encode({ alg: "HS256", typ: "JWT" }),
    encode({ iss: "supabase", role, iat: now, exp: now + 7 * 86400 }),
  ].join(".");
  return unsigned + "." + createHmac("sha256", jwtSecret).update(unsigned).digest("base64url");
}

const anonKey = makeJwt("anon");
const serviceKey = makeJwt("service_role");
const gatewayPath = join(directory, "kong.json");
const services = [
  { name: "auth", url: "http://auth:9999", prefix: "/auth/v1" },
  { name: "rest", url: "http://rest:3000", prefix: "/rest/v1" },
].map(({ name, url, prefix }) => ({
  name,
  url,
  routes: [{
    name,
    paths: [prefix],
    strip_path: true,
    plugins: [{ name: "key-auth", config: { key_names: ["apikey"], hide_credentials: true } }],
  }],
}));

await writeFile(gatewayPath, JSON.stringify({
  _format_version: "2.1",
  services,
  consumers: [
    { username: "anon", keyauth_credentials: [{ key: anonKey }] },
    { username: "service_role", keyauth_credentials: [{ key: serviceKey }] },
  ],
}), { flag: "wx", mode: 0o644 });

const project = directory.split("-").at(-1).toLowerCase();
await writeFile(join(directory, "compose.env"), [
  `COMPOSE_PROJECT_NAME=fulvio-security-${project}`,
  `FULVIO_LOCAL_PG_PASSWORD=${randomBytes(24).toString("hex")}`,
  `FULVIO_LOCAL_JWT_SECRET=${jwtSecret}`,
  `FULVIO_LOCAL_GATEWAY_CONFIG=${gatewayPath}`,
  `BOOKING_TEST_SUPABASE_URL=http://127.0.0.1:55421`,
  `BOOKING_TEST_ANON_KEY=${anonKey}`,
  `BOOKING_TEST_SERVICE_ROLE_KEY=${serviceKey}`,
  "",
].join("\n"), { flag: "wx", mode: 0o600 });
// La directory da mkdtemp è privata. Kong legge soltanto il file montato.
console.log(directory);
