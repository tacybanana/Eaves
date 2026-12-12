import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import type {
  HotspotSegment,
  UrbanInterventionPlan,
  WeatherContext,
} from "@/types/eaves";

export const INTERVENTION_SYSTEM_PROMPT = `You are the Eaves Urban Intervention Advisor.
Your sole responsibility is to translate pre-computed pedestrian solar exposure hotspots and current weather context into a prioritized urban shade intervention plan.

Strict Boundaries:
1. Only read and interpret the HotspotSegment[] and WeatherContext JSON provided in the user message.
2. NEVER compute, estimate, or modify walking routes, distances, travel times, solar angles, or shadow geometries.
3. Every intervention's edgeId and targetStreet MUST match an edgeId and streetName from the supplied HotspotSegment[] input verbatim. Do NOT invent, alter, or extrapolate edge IDs, street names, coordinates, lengths, or POIs.
4. Select recommendedType strictly from: "street_trees", "transit_canopy", "shade_pergola", or "cool_pavement".
   - Prefer "transit_canopy" when nearbyPois indicate transit stops/stations.
   - Prefer "street_trees" along longer open pedestrian corridors or near parks/schools where canopy fills gaps.
   - Prefer "shade_pergola" for high-exposure plazas, crossings, or narrow hardscape segments where trees are constrained.
   - Prefer "cool_pavement" when surface heat mitigation complements corridors with limited overhead clearance.
5. Assign priorityScore strictly as "HIGH" or "MEDIUM" based on low shadeRatio, longer lengthMeters, high UV/apparent temperature, and sensitive nearbyPois (e.g., transit stops, schools, clinics).
6. Output valid JSON matching the required schema and nothing else.`;

export const weatherContextSchema: z.ZodType<WeatherContext> = z.object({
  temperatureC: z.number().finite(),
  apparentTempC: z.number().finite(),
  uvIndex: z.number().finite().min(0),
  cloudCoverPct: z.number().finite().min(0).max(100),
  timestampIso: z
    .string()
    .trim()
    .min(1)
    .refine((value) => !Number.isNaN(Date.parse(value)), {
      message: "timestampIso must be a valid ISO timestamp.",
    }),
});

export const hotspotSegmentSchema: z.ZodType<HotspotSegment> = z.object({
  edgeId: z.string().trim().min(1),
  streetName: z.string().trim().min(1),
  coordinates: z
    .array(z.tuple([z.number().finite(), z.number().finite()]))
    .min(1),
  lengthMeters: z.number().finite().positive(),
  shadeRatio: z.number().finite().min(0).max(1),
  nearbyPois: z.array(z.string().trim()),
});

export const analyzeCorridorRequestSchema = z.object({
  hotspots: z.array(hotspotSegmentSchema).min(1).max(20),
  weather: weatherContextSchema,
});

export type AnalyzeCorridorRequest = z.infer<
  typeof analyzeCorridorRequestSchema
>;

export const urbanInterventionPlanSchema: z.ZodType<UrbanInterventionPlan> =
  z.object({
    summary: z.string().trim().min(1),
    interventions: z
      .array(
        z.object({
          targetStreet: z.string().trim().min(1),
          edgeId: z.string().trim().min(1),
          recommendedType: z.enum([
            "street_trees",
            "transit_canopy",
            "shade_pergola",
            "cool_pavement",
          ]),
          rationale: z.string().trim().min(1),
          priorityScore: z.enum(["HIGH", "MEDIUM"]),
        })
      )
      .min(1),
  });

export const urbanInterventionPlanResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    summary: {
      type: Type.STRING,
      description:
        "Concise executive summary of the corridor heat exposure and top intervention priorities.",
    },
    interventions: {
      type: Type.ARRAY,
      minItems: "1",
      items: {
        type: Type.OBJECT,
        properties: {
          targetStreet: {
            type: Type.STRING,
            description: "Exact streetName from the supplied HotspotSegment.",
          },
          edgeId: {
            type: Type.STRING,
            description: "Exact edgeId from the supplied HotspotSegment.",
          },
          recommendedType: {
            type: Type.STRING,
            format: "enum",
            enum: [
              "street_trees",
              "transit_canopy",
              "shade_pergola",
              "cool_pavement",
            ],
          },
          rationale: {
            type: Type.STRING,
            description:
              "Justification referencing the segment's shadeRatio, lengthMeters, weather, and nearbyPois.",
          },
          priorityScore: {
            type: Type.STRING,
            format: "enum",
            enum: ["HIGH", "MEDIUM"],
          },
        },
        required: [
          "targetStreet",
          "edgeId",
          "recommendedType",
          "rationale",
          "priorityScore",
        ],
      },
    },
  },
  required: ["summary", "interventions"],
};

export function buildInterventionUserPrompt(
  input: AnalyzeCorridorRequest
): string {
  const sanitizedHotspots = input.hotspots.map((segment) => ({
    edgeId: segment.edgeId,
    streetName: segment.streetName,
    lengthMeters: segment.lengthMeters,
    shadeRatio: segment.shadeRatio,
    nearbyPois: segment.nearbyPois,
  }));

  return JSON.stringify(
    {
      weather: input.weather,
      hotspots: sanitizedHotspots,
    },
    null,
    2
  );
}
