import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { getIsolatedConnection } from "./helpers/sql-isolation.mjs";

export const runSqlLocal = (env = process.env, args = process.argv.slice(2)) => {
  try {
    const connection = getIsolatedConnection(env);
    if (!connection) {
      console.log("Test SQL non eseguiti: manca l'abilitazione esplicita dell'ambiente locale.");
      return 0;
    }
    if (args.length !== 1 || !["--baseline", "--candidate"].includes(args[0])) {
      throw new Error("Usare --baseline oppure --candidate");
    }
    const childEnv = { ...env };
    for (const name of ["PGHOSTADDR", "PGSERVICE", "PGSERVICEFILE", "PGOPTIONS"]) delete childEnv[name];
    Object.assign(childEnv, connection, {
      PGCONNECT_TIMEOUT: "5",
      PGPASSFILE: "/dev/null",
      PGOPTIONS: "-c booking.security_test_isolated=1",
    });
    const result = spawnSync("psql", [
      "-X", "--no-password", "--no-align", "--tuples-only", "--set=ON_ERROR_STOP=1",
      `--set=apply_candidates=${args[0] === "--candidate" ? "1" : "0"}`,
      "--file", fileURLToPath(new URL("./sql/proposal-authorization.test.sql", import.meta.url)),
    ], { env: childEnv, encoding: "utf8" });
    if (result.error?.code === "ENOENT") throw new Error("psql non disponibile: nessun test SQL eseguito");
    // Solo nomi/esiti dei test: niente connessioni, password o righe applicative nei log.
    for (const line of (result.stdout ?? "").split(/\r?\n/)) {
      if (/^[a-z_]+\|(true|false)$/.test(line)) console.log(line);
    }
    if (result.status !== 0) throw new Error("Collaudo SQL fallito: verificare prerequisiti e casi indicati; transazione non confermata");
    console.log("Collaudo SQL locale passato; DDL e righe fixture annullati con ROLLBACK (le sequenze possono avanzare).");
    return 0;
  } catch (error) {
    // Le eccezioni del parser URL possono includere la connessione: non stamparle.
    const safe = error instanceof Error && !error.message.includes("://") ? error.message : "Configurazione locale non ammessa";
    console.error(safe);
    return 1;
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = runSqlLocal();
}
