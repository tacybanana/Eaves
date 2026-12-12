import { GoogleGenAI } from "@google/genai";
import { NextRequest, NextResponse } from "next/server";
import {
  analyzeCorridorRequestSchema,
  buildInterventionUserPrompt,
  INTERVENTION_SYSTEM_PROMPT,
  urbanInterventionPlanResponseSchema,
  urbanInterventionPlanSchema,
} from "@/lib/ai/interventionPrompt";

const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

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

  const allowedEdgeIds = new Set(
    parsedBody.data.hotspots.map((hotspot) => hotspot.edgeId)
  );
  const unknownEdgeIds = validatedPlan.data.interventions
    .map((item) => item.edgeId)
    .filter((edgeId) => !allowedEdgeIds.has(edgeId));

  if (unknownEdgeIds.length > 0) {
    return NextResponse.json(
      {
        error:
          "Model output referenced unknown edgeId values not present in the input hotspots.",
        unknownEdgeIds,
      },
      { status: 502 }
    );
  }

  return NextResponse.json(validatedPlan.data, { status: 200 });
}
