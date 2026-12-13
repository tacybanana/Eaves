import { GoogleGenAI } from "@google/genai";
import { NextRequest, NextResponse } from "next/server";
import {
  analyzeCorridorRequestSchema,
  buildInterventionUserPrompt,
  GENERIC_UPSTREAM_PLAN_ERROR,
  INTERVENTION_SYSTEM_PROMPT,
  urbanInterventionPlanResponseSchema,
  validateModelInterventionResponse,
} from "@/lib/ai/interventionPrompt";

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const MAX_REQUEST_BYTES = 64 * 1024;
const GEMINI_TIMEOUT_MS = 20_000;

function getSafeGeminiErrorMeta(error: unknown): {
  name: string;
  status?: number;
} {
  if (error && typeof error === "object") {
    const record = error as { name?: unknown; status?: unknown };
    const name =
      typeof record.name === "string" && record.name.length > 0
        ? record.name
        : "UnknownError";
    const status =
      typeof record.status === "number" && Number.isFinite(record.status)
        ? record.status
        : undefined;
    return status !== undefined ? { name, status } : { name };
  }
  return { name: "UnknownError" };
}

type ReadJsonResult =
  | { ok: true; data: unknown }
  | { ok: false; status: 400 | 413; error: string };

async function readJsonWithByteLimit(
  request: NextRequest,
  maxBytes: number
): Promise<ReadJsonResult> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return {
        ok: false,
        status: 413,
        error: "Request body exceeds maximum allowed size (64 KB).",
      };
    }
  }

  if (!request.body) {
    return {
      ok: false,
      status: 400,
      error: "Request body must be valid JSON.",
    };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value || value.byteLength === 0) {
        continue;
      }
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return {
          ok: false,
          status: 413,
          error: "Request body exceeds maximum allowed size (64 KB).",
        };
      }
      chunks.push(value);
    }
  } catch {
    return {
      ok: false,
      status: 400,
      error: "Request body must be valid JSON.",
    };
  }

  const decoder = new TextDecoder("utf-8", { fatal: true });
  let rawText = "";
  try {
    for (let i = 0; i < chunks.length; i++) {
      rawText += decoder.decode(chunks[i], { stream: i < chunks.length - 1 });
    }
    rawText += decoder.decode();
  } catch {
    return {
      ok: false,
      status: 400,
      error: "Request body must be valid UTF-8 JSON.",
    };
  }

  if (!rawText.trim()) {
    return {
      ok: false,
      status: 400,
      error: "Request body must be valid JSON.",
    };
  }

  try {
    return { ok: true, data: JSON.parse(rawText) };
  } catch {
    return {
      ok: false,
      status: 400,
      error: "Request body must be valid JSON.",
    };
  }
}

export async function POST(request: NextRequest) {
  const bodyResult = await readJsonWithByteLimit(request, MAX_REQUEST_BYTES);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error },
      { status: bodyResult.status }
    );
  }
  const rawBody = bodyResult.data;

  const parsedBody = analyzeCorridorRequestSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return NextResponse.json(
      {
        error: "Invalid analyze-corridor request payload.",
        issues: parsedBody.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400 }
    );
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "Urban Intervention Advisor is unavailable because GEMINI_API_KEY is not configured on the server.",
      },
      { status: 503 }
    );
  }

  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const ai = new GoogleGenAI({ apiKey });

  const abortController = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    abortController.abort();
  }, GEMINI_TIMEOUT_MS);
  const onClientAbort = () => abortController.abort();
  request.signal.addEventListener("abort", onClientAbort, { once: true });

  let responseText: string | undefined;
  try {
    const response = await ai.models.generateContent({
      model,
      contents: buildInterventionUserPrompt(parsedBody.data),
      config: {
        systemInstruction: INTERVENTION_SYSTEM_PROMPT,
        responseMimeType: "application/json",
        responseSchema: urbanInterventionPlanResponseSchema,
        temperature: 0.2,
        abortSignal: abortController.signal,
      },
    });
    responseText = response.text;
  } catch (error) {
    if (timedOut) {
      console.error("[analyze-corridor] Gemini request timed out", {
        name: "TimeoutError",
      });
      return NextResponse.json(
        { error: "Upstream advisor request timed out." },
        { status: 504 }
      );
    }

    console.error(
      "[analyze-corridor] Gemini request failed",
      getSafeGeminiErrorMeta(error)
    );
    return NextResponse.json(
      { error: "Failed to generate intervention plan from upstream advisor." },
      { status: 502 }
    );
  } finally {
    clearTimeout(timeoutId);
    request.signal.removeEventListener("abort", onClientAbort);
  }

  const validation = validateModelInterventionResponse(
    responseText,
    parsedBody.data.hotspots
  );
  if (!validation.ok) {
    switch (validation.reason) {
      case "empty_response":
        console.error("[analyze-corridor] Upstream advisor returned empty text");
        break;
      case "invalid_json":
        console.error("[analyze-corridor] Upstream advisor returned invalid JSON");
        break;
      case "schema_validation":
        console.error("[analyze-corridor] Upstream advisor schema validation failed", {
          issues: validation.issues,
        });
        break;
      case "unknown_edge_id":
        console.error("[analyze-corridor] Upstream advisor returned unknown edgeIds", {
          unknownEdgeIds: validation.unknownEdgeIds,
        });
        break;
      case "street_mismatch":
        console.error("[analyze-corridor] Upstream advisor targetStreet mismatch", {
          mismatches: validation.mismatches,
        });
        break;
    }

    return NextResponse.json(
      { error: GENERIC_UPSTREAM_PLAN_ERROR },
      { status: 502 }
    );
  }

  return NextResponse.json(validation.plan, { status: 200 });
}
