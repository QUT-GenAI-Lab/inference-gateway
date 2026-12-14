import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createOpenApiDocument } from "../src/openapi";

export function createDevDocs(apiUrl: string, app: Parameters<typeof createOpenApiDocument>[1]) {
  const spec = createOpenApiDocument(apiUrl, app);
  delete spec.security;
  delete spec.components?.securitySchemes?.apiKey;
  for (const path of Object.values(spec.paths ?? {})) {
    for (const operation of Object.values(path ?? {})) {
      if (operation && typeof operation === "object" && "security" in operation) {
        delete operation.security;
      }
    }
  }

  const schema = JSON.stringify(spec);
  const revision = '"' + createHash("sha256").update(schema).digest("hex") + '"';
  const publicDir = join(__dirname, "../public");
  const initializer = readFileSync(join(publicDir, "swagger-initializer.js"), "utf8");
  const docs = new Hono();

  docs.get("/swagger.json", (c) => c.body(schema, 200, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    ETag: revision,
  }));
  docs.get("/swagger-initializer.js", (c) => c.body(initializer + `
    async function checkSchema() {
      try {
        const response = await fetch("./swagger.json", {
          method: "HEAD",
          cache: "no-store",
          signal: AbortSignal.timeout(3000),
        });
        const revision = response.headers.get("ETag");
        if (response.ok && revision && revision !== ${JSON.stringify(revision)}) {
          window.location.reload();
          return;
        }
      } catch {
        // The watch process may be restarting.
      }
      setTimeout(checkSchema, 1000);
    }
    setTimeout(checkSchema, 1000);
  `, 200, {
    "Content-Type": "text/javascript",
    "Cache-Control": "no-store",
  }));
  docs.get("*", serveStatic({ root: publicDir }));

  return docs;
}
