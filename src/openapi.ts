import type { OpenAPIHono } from "@hono/zod-openapi";

export function createOpenApiDocument(baseUrl: string, app: OpenAPIHono) {
  return app.getOpenAPIDocument({
    openapi: "3.1.0",
    info: { title: "Inference Gateway API", version: "1.0.0" },
    servers: [{ url: baseUrl }],
  });
}
