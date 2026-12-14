import assert from "node:assert/strict";
import { test } from "node:test";

const baseUrl = process.env.GATEWAY_BASE_URL ?? "http://127.0.0.1:3000";

test("GET /health reports healthy", async () => {
  const response = await fetch(new URL("/health", baseUrl), {
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok" });
});

for (const path of ["/generate/chat", "/generate/image", "/predict/next-token"]) {
  test(`POST ${path} returns unavailable in local development`, async () => {
    const response = await fetch(new URL(path, baseUrl), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "amazon.nova-micro-v1:0",
        messages: [{ role: "user", content: "Hello" }],
      }),
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      error: "Inference is unavailable in local development.",
    });
  });
}
