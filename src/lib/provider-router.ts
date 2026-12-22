import { BedrockProvider } from "./bedrock-provider";
import { Ec2GenerateChatProviderClassFactory } from "./ec2-providers/generate-chat-provider";
import { Ec2GenerateImageProviderClassFactory } from "./ec2-providers/generate-image-provider";
import type {
  GenerateChatProvider,
  GenerateImageProvider,
  NextTokenProvider,
} from "./provider";
import { SageMakerGpt2Provider } from "./sagemaker-gpt2-provider";
import { SageMakerGenerateChatProviderClassFactory } from "./sagemaker-providers/generate-chat-provider";
import { SageMakerGenerateImageProviderClassFactory } from "./sagemaker-providers/generate-image-provider";

import { z } from "zod";
import config from "../../config/prod.json";
import { GENERATE_CHAT_PROVIDER_NAMES } from "./model-ids";
import { completeProfile, generationModelIds, modelIds, nextTokenModelId, target } from "./profile";

const schema = z.strictObject({
  models: z.array(z.discriminatedUnion("provider", [
    z.strictObject({ id: z.enum(GENERATE_CHAT_PROVIDER_NAMES), provider: z.literal("bedrock") }),
    z.strictObject({ id: z.enum(modelIds), provider: z.literal("sagemaker"), endpoint: target }),
    z.strictObject({ id: z.enum(generationModelIds), provider: z.literal("ec2"), service: target }),
  ])),
});
const profile = completeProfile(schema.parse(config).models);
const nextToken = profile.find((model) => model.id === nextTokenModelId && model.provider === "sagemaker");
if (nextToken?.provider !== "sagemaker") throw new Error("Missing GPT-2 SageMaker model");
const nextTokenEndpoint = nextToken.endpoint;
const chats = new Map<string, new () => GenerateChatProvider>();
const images = new Map<string, new () => GenerateImageProvider>();

for (const model of profile) {
  if (model.id === nextTokenModelId) continue;
  if (GENERATE_CHAT_PROVIDER_NAMES.some((id) => id === model.id)) {
    const Provider = model.provider === "bedrock" ? BedrockProvider
      : model.provider === "ec2" ? Ec2GenerateChatProviderClassFactory(model.service, model.id)
        : SageMakerGenerateChatProviderClassFactory(model.endpoint);
    chats.set(model.id, Provider);
  } else if (model.provider === "ec2") {
    images.set(model.id, Ec2GenerateImageProviderClassFactory(model.service, model.id));
  } else if (model.provider === "sagemaker") {
    images.set(model.id, SageMakerGenerateImageProviderClassFactory(model.endpoint));
  }
}

export function lookupDeployedChat(modelId: string) {
  const Provider = chats.get(modelId);
  return Provider && new Provider();
}

export function lookupDeployedImage(modelId: string) {
  const Provider = images.get(modelId);
  return Provider && new Provider();
}

export function lookupDeployedNextToken(): NextTokenProvider {
  return new SageMakerGpt2Provider(nextTokenEndpoint);
}
