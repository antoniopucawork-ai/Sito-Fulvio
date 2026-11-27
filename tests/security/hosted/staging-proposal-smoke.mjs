import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const [keysPath, fixturePath] = process.argv.slice(2);
const keys = JSON.parse(readFileSync(keysPath, "utf8"));
const fixtures = JSON.parse(readFileSync(fixturePath, "utf8"));
const base = "https://vyzestfbjiuafvkbzpmr.supabase.co";
assert.equal(fixtures.base, base);
const service = keys.find(key => key.name === "service_role")?.api_key;
const anon = keys.find(key => key.name === "anon")?.api_key;
for (const key of [service, anon]) {
  assert.equal(JSON.parse(Buffer.from(key.split(".")[1], "base64url")).ref, "vyzestfbjiuafvkbzpmr");
}
let passed = 0;
const check = (name, valid) => {
  assert.ok(valid, name);
  passed++;
  console.log("PASS " + name);
};
async function call(path, body, method = "POST") {
  assert.equal(new URL(path, base).origin, base);
  const result = await fetch(base + path, {
    method, redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { apikey: anon, Authorization: `Bearer ${service}`, "Content-Type": "application/json", Prefer: "return=representation" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  assert.equal(result.status, 200, "HTTP RPC di staging");
  return result.json();
}
const rpc = (name, args) => call("/rest/v1/rpc/" + name, args);
try {
  assert.ok(fixtures.bookingIds.every(id => Number.isSafeInteger(id) && id > 0));
  const rows = await call(`/rest/v1/bookings?id=in.(${fixtures.bookingIds.join(",")})&select=id,status,appointment_date`, undefined, "GET");
  const pending = rows.find(row => row.status === "pending");
  assert.ok(pending, "Fixture pending mancante");
  const hash = randomBytes(32).toString("hex");
  const booking = pending.id;
  check("Preparazione senza bozza negata", (await rpc("prepare_booking_proposal_send", { p_booking_id: booking, p_token_hash: hash })).success === false);
  await call(`/rest/v1/bookings?id=eq.${booking}`, {
    proposed_date: pending.appointment_date, proposed_time: "14:30", proposal_status: "draft",
  }, "PATCH");
  check("Preparazione bozza", (await rpc("prepare_booking_proposal_send", { p_booking_id: booking, p_token_hash: hash })).success === true);
  check("Doppia preparazione negata", (await rpc("prepare_booking_proposal_send", { p_booking_id: booking, p_token_hash: randomBytes(32).toString("hex") })).success === false);
  check("Token malformato negato", (await rpc("respond_to_booking_proposal", { p_token_hash: "invalid", p_response: "accepted" })).success === false);
  check("Risposta prima dell'invio negata", (await rpc("respond_to_booking_proposal", { p_token_hash: hash, p_response: "accepted" })).success === false);
  // Solo stato sintetico DB. Nessuna richiesta al provider di invio.
  check("Completamento invio simulato", (await rpc("complete_booking_proposal_send", {
    p_booking_id: booking, p_token_hash: hash, p_outcome: "accepted_by_provider",
  })).success === true);
  check("Accettazione proposta", (await rpc("respond_to_booking_proposal", { p_token_hash: hash, p_response: "accepted" })).success === true);
  const [updated] = await call(`/rest/v1/bookings?id=eq.${booking}&select=status,proposal_status`, undefined, "GET");
  check("Accettazione mantiene pending", updated.status === "pending" && updated.proposal_status === "accepted");
  check("Riutilizzo token negato", (await rpc("respond_to_booking_proposal", { p_token_hash: hash, p_response: "declined" })).success === false);
  console.log(`Risultati RPC proposta hosted: ${passed} verifiche superate, zero invii email.`);
} catch (error) {
  console.error(`Prova RPC interrotta dopo ${passed} pass. ` +
    (error instanceof assert.AssertionError ? error.message.split("\n")[0] : "Errore trasporto o configurazione."));
  process.exitCode = 1;
}
