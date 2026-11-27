import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { connect } from "node:net";
import { networkInterfaces } from "node:os";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { fileURLToPath } from "node:url";

const expectedServices = ["auth", "db", "gateway", "mail", "rest"];
const expectedMappings = ["gateway|8000/tcp|127.0.0.1|55421", "mail|8025/tcp|127.0.0.1|55424"];

function requireCheck(condition, message) {
  if (!condition) throw new Error(message);
}

function docker(args) {
  const result = spawnSync("docker", args, { encoding: "utf8", timeout: 8000 });
  requireCheck(result.status === 0, "Il comando Docker di verifica non è riuscito.");
  return result.stdout.trim();
}

function canConnect(host, port) {
  return new Promise((resolve) => {
    const socket = connect({ host, port });
    const end = (connected) => {
      socket.destroy();
      resolve(connected);
    };
    socket.setTimeout(500, () => end(false));
    socket.once("error", () => end(false));
    socket.once("connect", () => end(true));
  });
}

async function verify() {
  requireCheck(process.argv.length === 3, "Indicare il percorso del compose.env generato da prepare.mjs.");
  const file = resolve(process.argv[2]);
  const env = parseEnv(readFileSync(file, "utf8"));
  const project = env.COMPOSE_PROJECT_NAME;
  requireCheck(/^fulvio-security-[a-z0-9]+$/.test(project ?? ""), "Progetto Docker non ammesso.");
  requireCheck(env.BOOKING_TEST_SUPABASE_URL === "http://127.0.0.1:55421", "Endpoint di prova non ammesso.");
  requireCheck(typeof env.BOOKING_TEST_ANON_KEY === "string", "Chiave anon locale mancante.");

  const explicitHost = process.env.DOCKER_CONTEXT ? undefined : process.env.DOCKER_HOST;
  const endpoint = explicitHost || docker(["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"]);
  requireCheck(endpoint.startsWith("unix://"), "Endpoint Docker locale con socket Unix richiesto.");

  const compose = fileURLToPath(new URL("./compose.yaml", import.meta.url));
  const ids = docker(["compose", "--project-name", project, "--env-file", file, "-f", compose, "ps", "-aq"]);
  requireCheck(ids.length > 0, "Nessun container trovato per il progetto di prova.");

  // Ispeziona campi mirati. L'intera configurazione Docker contiene credenziali.
  const template = '{{index .Config.Labels "com.docker.compose.service"}} {{.State.Status}} ' +
    '{{.HostConfig.NetworkMode}} {{.HostConfig.PublishAllPorts}} {{json .NetworkSettings.Ports}}';
  const containers = docker(["inspect", "--format", template, ...ids.split(/\s+/)]).split("\n");
  const services = [];
  const mappings = [];
  for (const container of containers) {
    const [service, status, mode, publishAll, bindings] = container.split(" ");
    requireCheck(status === "running" && mode !== "host" && publishAll === "false",
      "Container fermo, su rete host o con pubblicazione automatica.");
    services.push(service);
    for (const [target, ports] of Object.entries(JSON.parse(bindings ?? "null") ?? {})) {
      for (const { HostIp, HostPort } of ports ?? []) mappings.push([service, target, HostIp, HostPort].join("|"));
    }
  }
  requireCheck(JSON.stringify(services.sort()) === JSON.stringify(expectedServices),
    "Insieme dei servizi Compose diverso da quello previsto.");
  requireCheck(JSON.stringify(mappings.sort()) === JSON.stringify(expectedMappings),
    "I mapping effettivi non corrispondono ai due binding loopback previsti.");
  console.log("Docker: 5 servizi verificati, 2 porte pubblicate esclusivamente su 127.0.0.1.");

  const addresses = Object.entries(networkInterfaces()).flatMap(([name, entries]) =>
    entries.filter(({ internal }) => !internal).map(({ address, family, scopeid }) =>
      family === "IPv6" && scopeid ? `${address}%${name}` : address));
  for (const port of [55421, 55424]) {
    requireCheck(await canConnect("127.0.0.1", port), "Porta loopback non raggiungibile.");
    const external = await Promise.all(["::1", ...addresses].map((address) => canConnect(address, port)));
    requireCheck(!external.some(Boolean), "Connessione TCP riuscita fuori dal binding IPv4 loopback atteso.");
  }

  const gateway = env.BOOKING_TEST_SUPABASE_URL;
  const request = (url, headers) => fetch(url, {
    headers, redirect: "error", signal: AbortSignal.timeout(5000),
  });
  const headers = { apikey: env.BOOKING_TEST_ANON_KEY, Authorization: `Bearer ${env.BOOKING_TEST_ANON_KEY}` };
  const results = await Promise.all([
    request(`${gateway}/auth/v1/health`, headers),
    request(`${gateway}/rest/v1/`, headers),
    request(`${gateway}/auth/v1/health`),
    request("http://127.0.0.1:55424/"),
  ]);
  const statuses = results.map(({ status }) => status);
  requireCheck(statuses.join(",") === "200,200,401,200",
    `Risposte inattese per Auth, REST, gateway senza chiave e Mailpit (${statuses.join(", ")}).`);
  console.log("HTTP: Auth, PostgREST e Mailpit raggiungibili. Gateway senza API key: 401.");
}

try {
  await verify();
} catch (error) {
  // I messaggi delle librerie possono includere configurazione o header.
  const safe = error instanceof Error && /^(Indicare|Progetto|Endpoint|Chiave|Il comando|Nessun|Container|Insieme|I mapping|Porta|Connessione|Risposte)/.test(error.message);
  console.error(safe ? error.message : "Verifica locale non riuscita.");
  process.exitCode = 1;
}
