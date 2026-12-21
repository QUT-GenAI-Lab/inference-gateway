import { loadDevModels } from "./config";
import { createOpenAIChatProvider } from "./openai-chat";
import { serve } from "@hono/node-server";
import { createLocalChatProvider, createLocalImageProvider, createLocalNextTokenProvider } from "./model-providers";
import { createDevDocs } from "./swagger";
import type { GenerateChatProvider, GenerateImageProvider } from "../src/lib/provider";
import { createGateway } from "../src/app";
import { createGenerateRoute } from "../src/routes/generate";
import { createPredictRoute } from "../src/routes/predict";
import {
  lookupMockChat,
  lookupMockImage,
  lookupMockNextToken,
} from "./mock-providers";

const hostname = process.env.GATEWAY_BIND_HOST ?? "127.0.0.1";
const apiPort = Number(process.env.GATEWAY_PORT || 3000);
const docsPort = Number(process.env.GATEWAY_DOCS_PORT || 3001);
const apiUrl = `http://localhost:${process.env.GATEWAY_PUBLIC_PORT || apiPort}`;
const docsUrl = `http://localhost:${process.env.GATEWAY_PUBLIC_DOCS_PORT || docsPort}`;

const liquidAiUrl = process.env.LIQUIDAI_MODEL_URL;
const gpt2Url = process.env.GPT2_MODEL_URL;
const models = loadDevModels();
const configuredChat = new Map<string, GenerateChatProvider>(models.flatMap((mapping) => {
  if (mapping.provider === "openai-compatible") {
    return [[mapping.id, createOpenAIChatProvider(mapping.baseUrl, mapping.model)] as const];
  }
  if (mapping.provider === "cpu-chat") {
    return [[mapping.id, createLocalChatProvider(liquidAiUrl || mapping.baseUrl)] as const];
  }
  return [];
}));
const configuredImage = new Map<string, GenerateImageProvider>(models.flatMap((mapping) => mapping.provider === "cpu-image"
  ? [[mapping.id, createLocalImageProvider(mapping.baseUrl, mapping.id)] as const]
  : [],
));
if (liquidAiUrl && !configuredChat.has("liquidai.lfm2.5-230m")) {
  configuredChat.set("liquidai.lfm2.5-230m", createLocalChatProvider(liquidAiUrl));
}
const localNextToken = gpt2Url && createLocalNextTokenProvider(gpt2Url);

const localApi = createGateway(
  createGenerateRoute(
    (model) => configuredChat.get(model) ?? lookupMockChat(model),
    (model) => configuredImage.get(model) ?? lookupMockImage(model),
  ),
  createPredictRoute(() => localNextToken || lookupMockNextToken()),
  {
    origin: [docsUrl, docsUrl.replace("localhost", "127.0.0.1")],
    allowMethods: ["GET", "POST"],
    allowHeaders: ["Content-Type"],
  },
);

const docs = createDevDocs(apiUrl, localApi);
serve({ hostname, port: apiPort, fetch: localApi.fetch },
  () => console.log(`Inference Gateway listening on ${apiUrl}`));
serve({ hostname, port: docsPort, fetch: docs.fetch },
  () => console.log(`Swagger UI listening on ${docsUrl}`));
