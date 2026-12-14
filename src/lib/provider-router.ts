import { BedrockProvider } from "./bedrock-provider";
import { Ec2GenerateChatProviderClassFactory } from "./ec2-providers/generate-chat-provider";
import { Ec2GenerateImageProviderClassFactory } from "./ec2-providers/generate-image-provider";
import type {
  GenerateChatProvider,
  GenerateImageProvider,
  NextTokenProvider,
} from "./provider";
import type {
  GENERATE_CHAT_PROVIDER_NAMES,
  GENERATE_IMAGE_PROVIDER_NAMES,
} from "./model-ids";
import { SageMakerGpt2Provider } from "./sagemaker-gpt2-provider";
import { SageMakerGenerateChatProviderClassFactory } from "./sagemaker-providers/generate-chat-provider";
import { SageMakerGenerateImageProviderClassFactory } from "./sagemaker-providers/generate-image-provider";

// Store constructors so providers are created only when requested.
// EC2 service names must match the GPU Compose catalog.
const GENERATE_CHAT_PROVIDERS = {
  "amazon.nova-micro-v1:0": BedrockProvider,
  "google.gemma-3-4b-it": BedrockProvider,
  "openai.gpt-oss-20b-1:0": BedrockProvider,
  "deepseek.v3-v1:0": BedrockProvider,
  "meta.llama-1-7b": SageMakerGenerateChatProviderClassFactory(
    "llama-1-7b-generate-text",
  ),
  "meta.llama-3.2-3b-instruct": SageMakerGenerateChatProviderClassFactory(
    "llama-3-2-3b-instruct-generate-text",
  ),
  "liquidai.lfm2.5-230m": SageMakerGenerateChatProviderClassFactory(
    "lfm2-5-230m-generate-text",
  ),
  "dev.meta.llama-3.2-3b-instruct": Ec2GenerateChatProviderClassFactory(
    "llama",
    "dev.meta.llama-3.2-3b-instruct",
  ),
} satisfies Record<(typeof GENERATE_CHAT_PROVIDER_NAMES)[number], new () => GenerateChatProvider>;

const GENERATE_IMAGE_PROVIDERS = {
  "stable-diffusion-v1-5/stable-diffusion-v1-5":
    SageMakerGenerateImageProviderClassFactory(
      "stable-diffusion-v1-5-generate-image",
    ),
  "dev.stable-diffusion-v1-5/stable-diffusion-v1-5":
    Ec2GenerateImageProviderClassFactory(
      "stable-diffusion",
      "dev.stable-diffusion-v1-5/stable-diffusion-v1-5",
    ),
} satisfies Record<(typeof GENERATE_IMAGE_PROVIDER_NAMES)[number], new () => GenerateImageProvider>;

function lookupProvider<Provider>(
  providers: Record<string, new () => Provider>,
  modelId: string,
): Provider | undefined {
  if (!Object.hasOwn(providers, modelId)) return undefined;
  const ProviderClass = providers[modelId];
  return new ProviderClass();
}

export function lookupDeployedChat(modelId: string) {
  return lookupProvider<GenerateChatProvider>(GENERATE_CHAT_PROVIDERS, modelId);
}

export function lookupDeployedImage(modelId: string) {
  return lookupProvider<GenerateImageProvider>(GENERATE_IMAGE_PROVIDERS, modelId);
}

export function lookupDeployedNextToken(): NextTokenProvider {
  return new SageMakerGpt2Provider();
}
