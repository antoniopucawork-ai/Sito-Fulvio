import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const [mode, envFile] = process.argv.slice(2);
const modes = ["--load-baseline", "--baseline", "--candidate"];

function run() {
  if (process.argv.length !== 4 || !modes.includes(mode) || !envFile) {
    console.error("Uso: run-compose-sql.mjs --load-baseline|--baseline|--candidate <compose.env>");
    return 1;
  }
  const { COMPOSE_PROJECT_NAME: project, BOOKING_TEST_SUPABASE_URL: base } = parseEnv(readFileSync(envFile, "utf8"));
  if (!/^fulvio-security-[a-z0-9]+$/.test(project ?? "") || base !== "http://127.0.0.1:55421") {
    console.error("Progetto di collaudo Docker non ammesso.");
    return 1;
  }
  const verification = spawnSync(process.execPath, ["tests/security/local/verify.mjs", envFile], { stdio: "inherit" });
  if (verification.status !== 0) return 1;

  const baseline = mode === "--load-baseline";
  const paths = baseline ? [
    "docs/database/baseline/2026-11-27.sql",
    "docs/database/snapshots/2026-11-16-booking-functions.sql",
  ] : [
    "tests/security/sql/proposal-authorization.test.sql",
    "docs/database/proposals/01_proposal-null-guards.sql",
    "docs/database/proposals/02_pending-inserts.sql",
  ];
  const archive = spawnSync("tar", ["-cf", "-", ...paths]);
  if (archive.status !== 0) {
    console.error("Impossibile preparare i file SQL locali.");
    return 1;
  }

  // PostgreSQL è raggiunto esclusivamente dal socket nel container verificato.
  // Il runner host e la validazione degli URL PostgreSQL restano invariati.
  const result = spawnSync("docker", [
    "compose", "--project-name", project, "--env-file", envFile, "-f", "tests/security/local/compose.yaml",
    "exec", "-T", "db", "sh", "-ec", `
      task_sql=$(mktemp -d)
      trap 'rm -rf -- "$task_sql"' EXIT
      tar -xf - -C "$task_sql"
      unset PGHOSTADDR PGSERVICE PGSERVICEFILE
      export PGPASSFILE=/dev/null
      local_psql () { psql -X -w -h /var/run/postgresql -p 5432 -d postgres -At -v ON_ERROR_STOP=1 "$@"; }
      if [ "$1" = "--load-baseline" ]; then
        local_psql -U supabase_admin -f - <<'SQL'
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public VERSION '1.7';
SQL
        PGOPTIONS="-c booking.local_baseline=1" local_psql -U postgres -f "$task_sql/docs/database/baseline/2026-11-27.sql"
      else
        candidate=0
        if [ "$1" = "--candidate" ]; then candidate=1; fi
        PGOPTIONS="-c booking.security_test_isolated=1" local_psql -U postgres -v apply_candidates="$candidate" \\
          -f "$task_sql/tests/security/sql/proposal-authorization.test.sql"
      fi
    `, "fulvio-local-sql", mode,
  ], { input: archive.stdout, encoding: "utf8", timeout: 60000 });
  for (const line of (result.stdout ?? "").split(/\r?\n/)) {
    if (/^[a-z_]+\|(true|false)$/.test(line)) console.log(line);
  }
  if (result.status !== 0) {
    console.error("SQL locale fallito. Verificare il catalogo e lo stato di baseline/candidate.");
    return 1;
  }
  console.log(baseline ? "Baseline caricata nel volume sintetico." : "SQL di verifica completato con ROLLBACK.");
  return 0;
}

try {
  process.exitCode = run();
} catch {
  console.error("Impossibile aprire la configurazione sintetica locale.");
  process.exitCode = 1;
}
