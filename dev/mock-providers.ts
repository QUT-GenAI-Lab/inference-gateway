import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  NEXT_TOKEN_MAX_TOP_K,
  type GenerateChatProvider,
  type GenerateImageProvider,
  type NextTokenProvider,
} from "../src/lib/provider";
import {
  GENERATE_CHAT_PROVIDER_NAMES,
  GENERATE_IMAGE_PROVIDER_NAMES,
} from "../src/lib/model-ids";

const ready = { isReady: async () => true };
const simulatedMetrics = {
  co2_emissions_grams: 0.012,
  energy_consumed_kwh: 0.00003,
  water_consumed_liters: 0.00006,
  detailed_emissions: {
    project_name: "local-mock",
    emissions: 0.000012,
    energy_consumed: 0.00003,
    water_consumed: 0.00006,
  },
};

const imageFixtures = {
  "image/png": "mock-image.png",
  "image/jpeg": "mock-image.jpg",
};

const totalWeight = NEXT_TOKEN_MAX_TOP_K * (NEXT_TOKEN_MAX_TOP_K + 1) / 2;

export function lookupMockChat(modelId: string): GenerateChatProvider | undefined {
  if (!GENERATE_CHAT_PROVIDER_NAMES.some((id) => id === modelId)) return undefined;

  return {
    ...ready,
    async generateChat({ includeEcoMetrics }) {
      return {
        content: "This is a simulated response from the local Inference Gateway.",
        ...(includeEcoMetrics ? { ecoMetrics: simulatedMetrics } : {}),
      };
    },
  };
}

export function lookupMockImage(modelId: string): GenerateImageProvider | undefined {
  if (!GENERATE_IMAGE_PROVIDER_NAMES.some((id) => id === modelId)) return undefined;

  return {
    ...ready,
    async generateImage(_input, contentType) {
      const path = join(__dirname, "fixtures", imageFixtures[contentType]);
      return { bytes: new Uint8Array(await readFile(path)), contentType };
    },
  };
}

export function lookupMockNextToken(): NextTokenProvider {
  return {
    ...ready,
    async predictNextToken({ top_k }) {
      return {
        tokens: Array.from({ length: top_k }, (_, index) => {
          // GPT-2 IDs 0–49 map to consecutive printable characters starting at "!".
          const token = String.fromCharCode(33 + index);
          const probability = (NEXT_TOKEN_MAX_TOP_K - index) / totalWeight;
          return {
            rank: index + 1,
            token_id: index,
            token,
            display: token,
            probability,
            percentage: probability * 100,
            logprob: Math.log(probability),
          };
        }),
      };
    },
  };
}
