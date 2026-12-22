import { existsSync, readFileSync } from "node:fs";
import { completeProfile, modelIds, nextTokenModelId } from "../src/lib/profile";
import { z } from "zod";
import { GENERATE_CHAT_PROVIDER_NAMES, GENERATE_IMAGE_PROVIDER_NAMES } from "../src/lib/model-ids";

const baseUrl = z.url({ protocol: /^https?$/ }).refine((value) => {
  const url = new URL(value);
  return !url.username && !url.password && !url.search && !url.hash;
}, "Use an HTTP(S) base URL without credentials, query, or fragment");

const bedrockModelIds = [
  "amazon.nova-micro-v1:0",
  "google.gemma-3-4b-it",
  "openai.gpt-oss-20b-1:0",
  "deepseek.v3-v1:0",
] as const satisfies readonly (typeof GENERATE_CHAT_PROVIDER_NAMES)[number][];

const modelsSchema = z.array(z.discriminatedUnion("provider", [
  z.strictObject({ id: z.enum(bedrockModelIds), provider: z.literal("bedrock") }),
  z.strictObject({
    id: z.enum(GENERATE_CHAT_PROVIDER_NAMES),
    provider: z.literal("openai-compatible"),
    baseUrl,
    model: z.string().trim().min(1),
  }),
  z.strictObject({ id: z.literal("liquidai.lfm2.5-230m"), provider: z.literal("cpu-chat"), baseUrl }),
  z.strictObject({ id: z.enum(GENERATE_IMAGE_PROVIDER_NAMES), provider: z.literal("cpu-image"), baseUrl }),
  z.strictObject({ id: z.literal(nextTokenModelId), provider: z.literal("cpu"), baseUrl }),
])).refine((models) => new Set(models.map(({ id }) => id)).size === models.length, {
  message: "Duplicate model IDs",
});

function readConfig(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"));
}

export function loadFixtureProfile() {
  const { models } = z.strictObject({
    models: z.array(z.strictObject({ id: z.enum(modelIds), provider: z.literal("fixture") })),
  }).parse(readConfig("config/test.json"));
  return completeProfile(models);
}

export function loadDevModels(awsDisabled: boolean) {
  const { models } = z.strictObject({
    models: modelsSchema.refine((models) => models.every(({ provider }) => provider !== "bedrock"), {
      message: "Select Bedrock in the local override",
    }),
  }).parse(readConfig("config/dev.json"));
  completeProfile(models);
  const override = "config/dev.local.json";
  if (!existsSync(override)) return models;
  const local = z.strictObject({
    models: modelsSchema,
  }).parse(readConfig(override));
  const enabled = local.models.filter(({ provider }) => !awsDisabled || provider !== "bedrock");
  return [...new Map([...models, ...enabled].map((model) => [model.id, model])).values()];
}
