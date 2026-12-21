import convict from "convict";
import { z } from "zod";
import { GENERATE_CHAT_PROVIDER_NAMES, GENERATE_IMAGE_PROVIDER_NAMES } from "../src/lib/model-ids";

const baseUrl = z.url({ protocol: /^https?$/ }).refine((value) => {
  const url = new URL(value);
  return !url.username && !url.password && !url.search && !url.hash;
}, "Use an HTTP(S) base URL without credentials, query, or fragment");

const modelsSchema = z.array(z.discriminatedUnion("provider", [
  z.strictObject({
    id: z.enum(GENERATE_CHAT_PROVIDER_NAMES),
    provider: z.literal("openai-compatible"),
    baseUrl,
    model: z.string().trim().min(1),
  }),
  z.strictObject({ id: z.literal("liquidai.lfm2.5-230m"), provider: z.literal("cpu-chat"), baseUrl }),
  z.strictObject({ id: z.enum(GENERATE_IMAGE_PROVIDER_NAMES), provider: z.literal("cpu-image"), baseUrl }),
])).refine((models) => new Set(models.map(({ id }) => id)).size === models.length, {
  message: "Duplicate model IDs",
});

export function loadDevModels() {
  const config = convict<{ models: unknown }>({
    models: { default: [], format: Array },
  });
  config.loadFile("config/dev.json").validate({ allowed: "strict" });
  return modelsSchema.parse(config.get("models"));
}
