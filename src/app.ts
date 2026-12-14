import { OpenAPIHono } from "@hono/zod-openapi";
import { cors } from "hono/cors";
import healthRoute from "./routes/health";
import type { createGenerateRoute } from "./routes/generate";
import type { createPredictRoute } from "./routes/predict";

export function createGateway(
  generateRoute: ReturnType<typeof createGenerateRoute>,
  predictRoute: ReturnType<typeof createPredictRoute>,
  corsOptions: Parameters<typeof cors>[0],
) {
  const app = new OpenAPIHono();
  app.use("*", cors(corsOptions));
  app.openAPIRegistry.registerComponent("securitySchemes", "apiKey", {
    type: "apiKey",
    in: "header",
    name: "x-api-key",
  });

  app.route("/health", healthRoute);
  app.route("/generate", generateRoute);
  app.route("/predict", predictRoute);
  return app;
}
