import { handle } from "hono/aws-lambda";
import { createGateway } from "./app";
import { createGenerateRoute } from "./routes/generate";
import { createPredictRoute } from "./routes/predict";
import {
  lookupDeployedChat,
  lookupDeployedImage,
  lookupDeployedNextToken,
} from "./lib/provider-router";

export const app = createGateway(
  createGenerateRoute(lookupDeployedChat, lookupDeployedImage),
  createPredictRoute(lookupDeployedNextToken),
  {
    origin: "*",
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowHeaders: ["*"],
  },
);

export const handler = handle(app);
