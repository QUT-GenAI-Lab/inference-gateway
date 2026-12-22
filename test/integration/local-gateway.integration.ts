import assert from "node:assert/strict";
import { test } from "node:test";
import { GenerateChatSchema, NextTokenSchema } from "../../src/lib/provider";

const baseUrl = process.env.GATEWAY_BASE_URL ?? "http://127.0.0.1:3000";

test("GET /health reports healthy", async () => {
  const response = await fetch(new URL("/health", baseUrl), {
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json() as { status: string }).status, "ok");
});

function post(path: string, input: object, accept?: string) {
  return fetch(new URL(path, baseUrl), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accept ? { Accept: accept } : {}),
    },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(Number(process.env.GATEWAY_REQUEST_TIMEOUT_MS || 120000)),
  });
}

const chatInput = {
  model: "amazon.nova-micro-v1:0",
  messages: [{ role: "user", content: "Hello" }],
};
const imageInput = {
  model: "dev.stable-diffusion-v1-5/stable-diffusion-v1-5",
  prompt: "A treehouse at sunset",
  dimensions: { width: 512, height: 512 },
  config: { num_inference_steps: 2 },
};

test("POST /generate/chat returns text and validates optional metrics", async () => {
  const input = { ...chatInput, includeEcoMetrics: true };
  const response = await post("/generate/chat", input);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^application\/json/);
  const output = GenerateChatSchema.output.parse(await response.json());
  assert.ok(output.content.trim().length);
});

test("POST /generate/image serves a 512 × 512 PNG", async () => {
  const response = await post("/generate/image", imageInput, "image/png");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/png");
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(bytes.subarray(12, 16).toString(), "IHDR");
  assert.equal(bytes.readUInt32BE(16), 512);
  assert.equal(bytes.readUInt32BE(20), 512);
});

test("POST /generate/image defaults to JPEG and rejects unsupported media types", async () => {
  const response = await post("/generate/image", imageInput);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/jpeg");
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(bytes.subarray(0, 2).toString("hex"), "ffd8");
  assert.equal(bytes.subarray(-2).toString("hex"), "ffd9");
  const rejected = await post("/generate/image", imageInput, "image/webp");
  assert.equal(rejected.status, 406);
});

test("POST /predict/next-token returns ranked probabilities", async () => {
  const input = { text: "The weather today is", top_k: 3 };
  const response = await post("/predict/next-token", input);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^application\/json/);
  const output = NextTokenSchema.output.parse(await response.json());
  assert.deepEqual(output.tokens.map(({ rank }) => rank), [1, 2, 3]);
  for (const token of output.tokens) {
    assert.ok(token.probability >= 0 && token.probability <= 1);
  }
  assert.ok(output.tokens.every((token, i) => !i || token.probability <= output.tokens[i - 1].probability));
});

test("inference rejects unknown models and invalid inputs", async () => {
  const cases = [
    ["/generate/chat", { ...chatInput, model: "unknown" }, 400],
    ["/generate/chat", { ...chatInput, includeEcoMetrics: "yes" }, 400],
    ["/generate/image", { ...imageInput, model: "unknown" }, 404],
    ["/generate/image", { ...imageInput, dimensions: { width: 511, height: 512 } }, 400],
    ["/predict/next-token", { text: 123 }, 400],
    ["/predict/next-token", { text: "hello", top_k: 1.5 }, 400],
  ] as const;
  for (const [path, input, status] of cases) {
    const response = await post(path, input);
    assert.equal(response.status, status, path);
    assert.match(response.headers.get("content-type") ?? "", /^application\/json/);
  }
});
