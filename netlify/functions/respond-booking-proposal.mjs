import { supabaseServiceHeaders } from "./_lib/supabaseServiceHeaders.mjs";
import { createHash } from "node:crypto";
import { notifyBookingProposalResponse } from "./_lib/bookingProposalResponseEmails.mjs";

const MAX_BODY_BYTES = 2048;
const TOKEN_REGEX = /^[a-f0-9]{64}$/;

const VALID_RESPONSES = new Set(["accepted", "declined"]);

const json = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });

export default async function handler(request) {
  // Soltanto POST: aprire un link non deve
  // registrare automaticamente una risposta.
  if (request.method !== "POST") {
    return json(
      {
        success: false,
        message: "Metodo non consentito.",
      },
      405,
    );
  }

  const contentType = request.headers.get("content-type") ?? "";

  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    return json(
      {
        success: false,
        message: "Formato richiesta non supportato.",
      },
      415,
    );
  }

  const contentLength = request.headers.get("content-length");

  if (contentLength !== null) {
    const size = Number(contentLength);

    if (!Number.isFinite(size) || size < 0 || size > MAX_BODY_BYTES) {
      return json(
        {
          success: false,
          message: "Richiesta troppo grande.",
        },
        413,
      );
    }
  }

  let payload;

  try {
    const rawBody = await request.text();

    if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
      return json(
        {
          success: false,
          message: "Richiesta troppo grande.",
        },
        413,
      );
    }

    payload = JSON.parse(rawBody);
  } catch {
    return json(
      {
        success: false,
        message: "Dati JSON non validi.",
      },
      400,
    );
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return json(
      {
        success: false,
        message: "Richiesta non valida.",
      },
      400,
    );
  }

  const { token, response: decision } = payload;

  if (
    typeof token !== "string" ||
    !TOKEN_REGEX.test(token) ||
    !VALID_RESPONSES.has(decision)
  ) {
    return json(
      {
        success: false,
        message: "Dati della risposta non validi.",
      },
      400,
    );
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    console.error("Configurazione Supabase mancante.");

    return json(
      {
        success: false,
        message: "Servizio temporaneamente non disponibile.",
      },
      503,
    );
  }

  // Il token originale non viene salvato
  // e non viene inserito nei log.
  const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");

  try {
    const rpcUrl = new URL(
      "/rest/v1/rpc/respond_to_booking_proposal",
      supabaseUrl,
    );

    const rpcResponse = await fetch(rpcUrl, {
      method: "POST",
      redirect: "error",
      headers: {
        ...supabaseServiceHeaders(serviceKey),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        p_token_hash: tokenHash,
        p_response: decision,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!rpcResponse.ok) {
      console.error("Errore registrazione risposta:", rpcResponse.status);

      return json(
        {
          success: false,
          message: "Impossibile registrare la risposta.",
        },
        502,
      );
    }

    const result = await rpcResponse.json().catch(() => null);

    if (result?.success !== true) {
      return json(
        {
          success: false,
          message:
            "Il collegamento non è valido, è scaduto oppure è già stato utilizzato.",
        },
        410,
      );
    }

    // La risposta è già registrata e il token è consumato. Un errore email
    // non deve far ripetere al cliente una decisione ormai salvata.
    try {
      const delivery = await notifyBookingProposalResponse({
        supabaseUrl, serviceKey, tokenHash, decision,
      });
      if (!["accepted_by_provider", "disabled"].includes(delivery.status)) {
        console.error("Risposta proposta salvata, notifica allo studio non verificata.", delivery.status);
      }
    } catch {
      console.error("Risposta proposta salvata, invio notifica allo studio fallito.");
    }

    return json({
      success: true,
      proposalStatus: decision,
      message:
        decision === "accepted"
          ? "La tua disponibilità è stata comunicata allo studio. L'appuntamento non è ancora confermato."
          : "Hai rifiutato la proposta. Lo studio potrà valutare una nuova disponibilità.",
    });
  } catch (error) {
    console.error(
      "Errore servizio risposta proposta:",
      error instanceof Error ? error.name : "Errore sconosciuto",
    );

    return json(
      {
        success: false,
        message: "Servizio temporaneamente non disponibile.",
      },
      502,
    );
  }
}
