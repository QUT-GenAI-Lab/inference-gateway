import assert from "node:assert/strict";
import { test } from "node:test";
import { inflateSync } from "node:zlib";
import { GenerateChatSchema, NextTokenSchema } from "../../src/lib/provider";

const baseUrl = process.env.GATEWAY_BASE_URL ?? "http://127.0.0.1:3000";

test("GET /health reports healthy", async () => {
  const response = await fetch(new URL("/health", baseUrl), {
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok" });
});

function post(path: string, input: object, accept?: string) {
  return fetch(new URL(path, baseUrl), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accept ? { Accept: accept } : {}),
    },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(5000),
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
};

test("POST /generate/chat returns repeatable simulated metrics on request", async () => {
  const input = { ...chatInput, includeEcoMetrics: true };
  const response = await post("/generate/chat", input);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^application\/json/);
  const output = GenerateChatSchema.output.parse(await response.json());
  assert.match(output.content, /simulated/);
  assert.equal(output.ecoMetrics?.detailed_emissions.project_name, "local-mock");
  assert.equal(output.ecoMetrics?.co2_emissions_grams, 0.012);
  assert.equal(output.ecoMetrics?.energy_consumed_kwh, 0.00003);
  assert.equal(output.ecoMetrics?.water_consumed_liters, 0.00006);
  const repeat = await post("/generate/chat", input);
  assert.equal(repeat.status, 200);
  assert.deepEqual(await repeat.json(), output);

  const withoutMetrics = await post("/generate/chat", chatInput);
  assert.equal(withoutMetrics.status, 200);
  assert.deepEqual(await withoutMetrics.json(), { content: output.content });
});

test("POST /generate/image serves a repeatable 512 × 512 PNG", async () => {
  const response = await post("/generate/image", imageInput, "image/png");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/png");
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(bytes.subarray(12, 16).toString(), "IHDR");
  assert.equal(bytes.readUInt32BE(16), 512);
  assert.equal(bytes.readUInt32BE(20), 512);

  const pngData: Buffer[] = [];
  for (let offset = 8; offset < bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString("ascii", offset + 4, offset + 8);
    if (type === "IDAT") pngData.push(bytes.subarray(offset + 8, offset + 8 + length));
    offset += length + 12;
  }
  assert.equal(inflateSync(Buffer.concat(pngData)).length, 512 * (1 + 512 * 3));
  const repeat = await post("/generate/image", imageInput, "image/png");
  assert.equal(repeat.status, 200);
  assert.deepEqual(Buffer.from(await repeat.arrayBuffer()), bytes);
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

test("POST /predict/next-token returns repeatable ranked probabilities", async () => {
  const input = { text: "The weather today is", top_k: 3 };
  const response = await post("/predict/next-token", input);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^application\/json/);
  const output = NextTokenSchema.output.parse(await response.json());
  assert.deepEqual(output.tokens.map(({ rank }) => rank), [1, 2, 3]);
  assert.deepEqual(output.tokens.map(({ token }) => token), ["!", '"', "#"]);
  for (const token of output.tokens) {
    assert.ok(token.probability > 0 && token.probability < 1);
    assert.equal(token.percentage, token.probability * 100);
    assert.equal(token.logprob, Math.log(token.probability));
  }
  const repeat = await post("/predict/next-token", input);
  assert.equal(repeat.status, 200);
  assert.deepEqual(await repeat.json(), output);

  const maximum = await post("/predict/next-token", { ...input, top_k: 100 });
  assert.equal(maximum.status, 200);
  const { tokens } = NextTokenSchema.output.parse(await maximum.json());
  assert.equal(tokens.length, 50);
  assert.ok(tokens.every((token, i) => !i || token.probability < tokens[i - 1].probability));
  assert.ok(Math.abs(tokens.reduce((sum, { probability }) => sum + probability, 0) - 1) < 1e-12);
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
