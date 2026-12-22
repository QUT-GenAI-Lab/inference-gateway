import { z } from "zod";
import { GENERATE_CHAT_PROVIDER_NAMES, GENERATE_IMAGE_PROVIDER_NAMES } from "./model-ids";

export const nextTokenModelId = "gpt-2";
export const generationModelIds = [...GENERATE_CHAT_PROVIDER_NAMES, ...GENERATE_IMAGE_PROVIDER_NAMES] as const;
export const modelIds = [...generationModelIds, nextTokenModelId] as const;

export function completeProfile<Model extends { id: string }>(models: Model[]) {
  const ids = new Set(models.map(({ id }) => id));
  if (ids.size !== models.length) throw new Error("Duplicate model IDs");
  if (!modelIds.every((id) => ids.has(id))) throw new Error("Missing model IDs");
  return models;
}

export const target = z.string().trim().min(1);
