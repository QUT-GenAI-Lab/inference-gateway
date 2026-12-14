import assert from "node:assert/strict";
import { test } from "node:test";

const apiUrl = process.env.GATEWAY_BASE_URL ?? "http://localhost:3000";
const docsUrl = process.env.GATEWAY_DOCS_URL ?? "http://localhost:3001";
const docsOrigin = new URL(docsUrl).origin;

test("Swagger UI serves assets and a live keyless OpenAPI document", async () => {
  const page = await fetch(docsUrl, { signal: AbortSignal.timeout(5000) });
  assert.equal(page.status, 200);
  assert.match(await page.text(), /swagger-initializer\.js/);

  const initializer = await fetch(new URL("/swagger-initializer.js", docsUrl), {
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(initializer.status, 200);
  assert.match(await initializer.text(), /url: "\.\/swagger\.json"/);

  const schemaUrl = new URL("/swagger.json", docsUrl);
  const response = await fetch(schemaUrl, { signal: AbortSignal.timeout(5000) });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /application\/json/);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const revision = response.headers.get("etag");
  assert.ok(revision);

  const document = await response.json() as {
    servers: { url: string }[];
    security?: unknown;
    components?: { securitySchemes?: Record<string, unknown> };
    paths: Record<string, Record<string, { responses: unknown; security?: unknown }>>;
  };
  assert.deepEqual(document.servers, [{ url: new URL(apiUrl).origin.replace("127.0.0.1", "localhost") }]);
  assert.equal(document.security, undefined);
  assert.equal(document.components?.securitySchemes?.apiKey, undefined);
  for (const [path, method] of [
    ["/health", "get"],
    ["/generate/chat", "post"],
    ["/generate/image", "post"],
    ["/predict/next-token", "post"],
  ]) {
    const operation = document.paths[path][method];
    assert.ok(operation.responses, `${method.toUpperCase()} ${path}`);
    assert.equal(operation.security, undefined);
  }

  const head = await fetch(schemaUrl, {
    method: "HEAD",
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("etag"), revision);

  const health = await fetch(new URL("/health", document.servers[0].url), {
    headers: { Origin: docsOrigin },
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(health.status, 200);
  assert.equal(health.headers.get("access-control-allow-origin"), docsOrigin);
  assert.deepEqual(await health.json(), { status: "ok" });
});
