import { verifyTurnstile } from "./verifyTurnstile.ts";

const assert = (condition: boolean, message: string) => {
  if (!condition) throw new Error(message);
};

// Nessuna variabile reale letta o modificata; nessuna richiesta di rete.
const withMocks = async (
  run: (calls: { count: number }) => Promise<void>,
  response: () => Promise<Response> = () =>
    Promise.reject(new Error("HTTP non predisposto")),
  secret: string | null = "turnstile-test-placeholder",
  hostname?: string,
) => {
  const originalFetch = globalThis.fetch;
  const originalEnvGet = Deno.env.get;
  const originalError = console.error;
  const calls = { count: 0 };

  try {
    Deno.env.get = (name: string) =>
      name === "TURNSTILE_SECRET_KEY" ? secret ?? undefined : hostname;
    console.error = () => {};
    globalThis.fetch = (input, options) => {
      calls.count += 1;
      assert(
        String(input) ===
          "https://challenges.cloudflare.com/turnstile/v0/siteverify",
        "Endpoint inatteso",
      );
      assert(options?.method === "POST", "Metodo inatteso");
      assert(options?.body instanceof URLSearchParams, "Formato inatteso");
      return response();
    };
    await run(calls);
  } finally {
    globalThis.fetch = originalFetch;
    Deno.env.get = originalEnvGet;
    console.error = originalError;
  }
};

for (const token of [undefined, null, "", "   ", 123, "x".repeat(2049)]) {
  Deno.test(`Turnstile rifiuta input non valido (${typeof token}, ${String(token).length} caratteri)`, () =>
    withMocks(async (calls) => {
      assert(
        await verifyTurnstile(token) === false,
        "Token non valido accettato",
      );
      assert(calls.count === 0, "Input non valido inoltrato al provider");
    }));
}

Deno.test("Turnstile accetta soltanto successo sul dominio autorizzato", () =>
  withMocks(
    async (calls) => {
      assert(
        await verifyTurnstile("token-test") === true,
        "Token valido rifiutato",
      );
      assert(calls.count === 1, "Numero richieste inatteso");
    },
    () =>
      Promise.resolve(
        Response.json({ success: true, hostname: "dottor-fulvio.netlify.app" }),
      ),
  ));

for (
  const result of [
    { success: false, hostname: "dottor-fulvio.netlify.app" },
    { success: true, hostname: "altro.example.invalid" },
    { success: true },
    null,
  ]
) {
  Deno.test(`Turnstile rifiuta risposta provider ${JSON.stringify(result)}`, () =>
    withMocks(async () => {
      assert(
        await verifyTurnstile("token-test") === false,
        "Risposta non valida accettata",
      );
    }, () => Promise.resolve(Response.json(result))));
}

Deno.test("Turnstile senza configurazione rifiuta senza rete", () =>
  withMocks(
    async (calls) => {
      assert(
        await verifyTurnstile("token-test") === false,
        "Configurazione assente accettata",
      );
      assert(calls.count === 0, "Provider contattato senza configurazione");
    },
    undefined,
    null,
  ));

for (
  const [label, response] of [
    [
      "HTTP 500",
      () => Promise.resolve(new Response("errore", { status: 500 })),
    ],
    ["JSON malformato", () => Promise.resolve(new Response("non JSON"))],
    [
      "timeout",
      () =>
        Promise.reject(new DOMException("Timeout di prova", "TimeoutError")),
    ],
  ] as const
) {
  Deno.test(`Turnstile rifiuta ${label}`, () =>
    withMocks(async () => {
      assert(
        await verifyTurnstile("token-test") === false,
        "Errore provider accettato",
      );
    }, response));
}

Deno.test("Turnstile accetta il successo sul solo hostname di preproduzione configurato", () =>
  withMocks(
    async () => assert(await verifyTurnstile("token-test"), "Hostname staging rifiutato"),
    () => Promise.resolve(Response.json({ success: true, hostname: "fulvio-stage.netlify.app" })),
    undefined,
    "fulvio-stage.netlify.app",
  ));

Deno.test("Turnstile rifiuta il successo dummy anche se il relativo hostname è configurato", () =>
  withMocks(
    async (calls) => {
      assert(!(await verifyTurnstile("token-test")), "Hostname dummy accettato");
      assert(calls.count === 0, "Configurazione dummy inoltrata al provider");
    },
    undefined,
    undefined,
    "example.com",
  ));
