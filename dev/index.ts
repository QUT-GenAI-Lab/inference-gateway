import { serve } from "@hono/node-server";
import { createLocalChatProvider, createLocalNextTokenProvider } from "./model-providers";
import { createDevDocs } from "./swagger";
import { createGateway } from "../src/app";
import { createGenerateRoute } from "../src/routes/generate";
import { createPredictRoute } from "../src/routes/predict";
import {
  lookupMockChat,
  lookupMockImage,
  lookupMockNextToken,
} from "./mock-providers";

const hostname = "127.0.0.1";
const apiPort = 3000;
const docsPort = 3001;
const apiUrl = `http://localhost:${apiPort}`;
const docsUrl = `http://localhost:${docsPort}`;

const liquidAiUrl = process.env.LIQUIDAI_MODEL_URL;
const gpt2Url = process.env.GPT2_MODEL_URL;
const localChat = liquidAiUrl && createLocalChatProvider(liquidAiUrl);
const localNextToken = gpt2Url && createLocalNextTokenProvider(gpt2Url);

const localApi = createGateway(
  createGenerateRoute(
    (model) => localChat && model === "liquidai.lfm2.5-230m"
      ? localChat
      : lookupMockChat(model),
    lookupMockImage,
  ),
  createPredictRoute(() => localNextToken || lookupMockNextToken()),
  {
    origin: [docsUrl, `http://${hostname}:${docsPort}`],
    allowMethods: ["GET", "POST"],
    allowHeaders: ["Content-Type"],
  },
);

const docs = createDevDocs(apiUrl, localApi);
serve({ hostname, port: apiPort, fetch: localApi.fetch },
  () => console.log(`Inference Gateway listening on ${apiUrl}`));
serve({ hostname, port: docsPort, fetch: docs.fetch },
  () => console.log(`Swagger UI listening on ${docsUrl}`));
