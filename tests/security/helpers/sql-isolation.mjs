import assert from "node:assert/strict";

export const getIsolatedConnection = (env) => {
  if (env.BOOKING_SECURITY_SQL_LOCAL !== "1") return null;
  assert.equal(env.BOOKING_TEST_NO_EXTERNAL_EFFECTS, "1", "Confermare ambiente sintetico privo di integrazioni reali");
  const url = new URL(env.BOOKING_TEST_DATABASE_URL);
  assert.ok(["postgres:", "postgresql:"].includes(url.protocol), "Protocollo PostgreSQL richiesto");
  assert.ok(["127.0.0.1", "[::1]"].includes(url.hostname), "SQL ammesso soltanto su loopback letterale");
  assert.ok(!url.search && !url.hash, "Parametri URL non ammessi");
  const database = decodeURIComponent(url.pathname.slice(1));
  assert.ok(database && !database.includes("/"), "Database locale non valido");
  assert.ok(url.username && url.password && url.port, "Specificare utente, password e porta esclusivamente locali");
  return {
    PGHOST: url.hostname === "[::1]" ? "::1" : url.hostname,
    PGPORT: url.port, PGDATABASE: database,
    PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password),
  };
};
