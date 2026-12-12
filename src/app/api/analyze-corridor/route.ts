import { GoogleGenAI } from "@google/genai";
import { NextRequest, NextResponse } from "next/server";
import {
  analyzeCorridorRequestSchema,
  buildInterventionUserPrompt,
  INTERVENTION_SYSTEM_PROMPT,
  urbanInterventionPlanResponseSchema,
  urbanInterventionPlanSchema,
  validateInterventionPlanReferences,
} from "@/lib/ai/interventionPrompt";

const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
const MAX_REQUEST_BYTES = 64 * 1024;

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
      },
    });
    responseText = response.text;
  } catch {
    return NextResponse.json(
      { error: "Failed to generate intervention plan from Gemini API." },
      { status: 502 }
    );
  }

  if (!responseText) {
    return NextResponse.json(
      { error: "Model returned an empty response." },
      { status: 502 }
    );
  }

  let parsedPlanJson: unknown;
  try {
    parsedPlanJson = JSON.parse(responseText);
  } catch {
    return NextResponse.json(
      { error: "Model output was not valid JSON." },
      { status: 502 }
    );
  }

  const validatedPlan = urbanInterventionPlanSchema.safeParse(parsedPlanJson);
  if (!validatedPlan.success) {
    return NextResponse.json(
      {
        error: "Model output failed UrbanInterventionPlan schema validation.",
        issues: validatedPlan.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 502 }
    );
  }

  const referenceValidation = validateInterventionPlanReferences(
    validatedPlan.data,
    parsedBody.data.hotspots
  );
  if (!referenceValidation.ok) {
    if (referenceValidation.reason === "unknown_edge_id") {
      return NextResponse.json(
        {
          error:
            "Model output referenced unknown edgeId values not present in the input hotspots.",
          unknownEdgeIds: referenceValidation.unknownEdgeIds,
        },
        { status: 502 }
      );
    }

    return NextResponse.json(
      {
        error:
          "Model output targetStreet did not match the streetName for its hotspot edgeId.",
      },
      { status: 502 }
    );
  }

  return NextResponse.json(referenceValidation.plan, { status: 200 });
}
