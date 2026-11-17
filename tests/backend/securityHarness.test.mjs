import { expect, test, vi } from "vitest";
import { assertCannotSelfPromote } from "../security/helpers/self-promotion.mjs";

const actors = { userToken: "user-test-placeholder", serviceKey: "service-test-placeholder", userId: "synthetic-user" };

test.each([401, 403])("autoattribuzione rifiutata con %s: controllo passa senza DELETE o privilegi aggiuntivi", async (status) => {
  const call = vi.fn().mockResolvedValueOnce({ status }).mockResolvedValueOnce({ status: 200, data: [] });
  await assertCannotSelfPromote({ call, ...actors });
  expect(call.mock.calls.map(([url,,options]) => [url, options?.method ?? "GET"])).toEqual([
    ["/rest/v1/admin_users", "POST"],
    ["/rest/v1/admin_users?user_id=eq.synthetic-user&select=user_id", "GET"],
  ]);
});

test("autoattribuzione erroneamente consentita: il test fallisce senza tentare pulizie privilegiate", async () => {
  const call = vi.fn().mockResolvedValue({ status: 201, data: [{ user_id: actors.userId }] });
  await expect(assertCannotSelfPromote({ call, ...actors })).rejects.toThrow("Autoattribuzione consentita");
  expect(call).toHaveBeenCalledTimes(1);
});

test("ruolo presente dopo un rifiuto apparente: il controllo fallisce", async () => {
  const call = vi.fn().mockResolvedValueOnce({ status: 403 }).mockResolvedValueOnce({ status: 200, data: [{ user_id: actors.userId }] });
  await expect(assertCannotSelfPromote({ call, ...actors })).rejects.toThrow("Il tentativo ha modificato");
});

import { getIsolatedConnection } from "../security/helpers/sql-isolation.mjs";

const isolated = { BOOKING_SECURITY_SQL_LOCAL: "1", BOOKING_TEST_NO_EXTERNAL_EFFECTS: "1" };
test("SQL non abilitato: nessuna connessione", () => {
  expect(getIsolatedConnection({})).toBeNull();
});
test.each([
  "postgresql://user:placeholder@remote.example.invalid:5432/postgres",
  "postgresql://user:placeholder@localhost:54322/postgres",
  "https://127.0.0.1:54322/postgres",
  "postgresql://user:placeholder@127.0.0.1:54322/postgres?host=remote.example.invalid",
])("SQL rifiuta destinazione o opzioni non ammesse (%s)", (url) => {
  expect(() => getIsolatedConnection({ ...isolated, BOOKING_TEST_DATABASE_URL: url })).toThrow();
});
test("SQL richiede la conferma di assenza di effetti esterni", () => {
  expect(() => getIsolatedConnection({ BOOKING_SECURITY_SQL_LOCAL: "1", BOOKING_TEST_DATABASE_URL: "postgresql://user:placeholder@127.0.0.1:54322/postgres" })).toThrow();
});
test("SQL locale: connessione passata tramite ambiente e non argomenti shell", () => {
  expect(getIsolatedConnection({ ...isolated, BOOKING_TEST_DATABASE_URL: "postgresql://user:placeholder@127.0.0.1:54322/postgres" })).toMatchObject({ PGHOST: "127.0.0.1", PGPORT: "54322", PGDATABASE: "postgres", PGUSER: "user" });
});
