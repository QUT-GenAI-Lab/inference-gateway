import defaultProfile from "../../../config/dev.json";
import { createServer as createHttpServer } from "node:http";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http2";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

const apiPort = process.env.GATEWAY_PORT || "3000";
const modelId = "amazon.nova-micro-v1:0";
const otherModelId = "google.gemma-3-4b-it";
const messages = [{ role: "user", content: "Hello" }];
const localText = "Ollama fixture";

test("Bedrock opt-in, repeat launches, AWS disabled, and missing credentials over HTTP", { timeout: 30_000 }, async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), "gateway-bedrock-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await mkdir(join(cwd, "config"));
  const local = createHttpServer((request, response) => {
    request.resume();
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify({ choices: [{ message: { content: localText } }] }));
  }).listen(0, "127.0.0.1");
  await once(local, "listening");
  t.after(() => local.close());
  const localAddress = local.address();
  assert.ok(localAddress && typeof localAddress === "object");
  await writeFile(join(cwd, "config/dev.json"), JSON.stringify({
    ...defaultProfile,
    models: defaultProfile.models.map((model) =>
      model.provider === "openai-compatible"
        ? { ...model, baseUrl: `http://127.0.0.1:${localAddress.port}/v1` }
        : model),
  }));

  const requests: { path?: string; authorization?: string; token?: string; body: unknown }[] = [];
  const endpoint = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    requests.push({
      path: request.url,
      authorization: request.headers.authorization,
      token: request.headers["x-amz-security-token"]?.toString(),
      body: JSON.parse(Buffer.concat(chunks).toString()),
    });
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify({ output: { message: { role: "assistant", content: [{ text: "Bedrock fixture" }] } } }));
  }).listen(0, "127.0.0.1");
  await once(endpoint, "listening");
  t.after(() => endpoint.close());
  const address = endpoint.address();
  assert.ok(address && typeof address === "object");

  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(AWS_|AMAZON_|LIQUIDAI_MODEL_URL$|GPT2_MODEL_URL$)/.test(name))),
    AWS_REGION: "us-east-1",
    AWS_CONFIG_FILE: join(cwd, "missing-aws-config"),
    AWS_SHARED_CREDENTIALS_FILE: join(cwd, "missing-aws-credentials"),
    AWS_EC2_METADATA_DISABLED: "true",
    AWS_ENDPOINT_URL_BEDROCK_RUNTIME: `http://127.0.0.1:${address.port}`,
    GATEWAY_BIND_HOST: "127.0.0.1",
    GATEWAY_PORT: apiPort,
    GATEWAY_DOCS_PORT: process.env.GATEWAY_DOCS_PORT || "3001",
  };
  const credentials = {
    AWS_ACCESS_KEY_ID: "TESTACCESSKEY",
    AWS_SECRET_ACCESS_KEY: "fixture-secret",
    AWS_SESSION_TOKEN: "fixture-token",
  };
  async function launch(args: string[], withCredentials: boolean, check: (output: string) => Promise<void>) {
    const child = spawn(process.execPath, [
      require.resolve("tsx/cli"),
      resolve("dev/index.ts"),
      ...args,
    ], { cwd, env: { ...env, ...(withCredentials ? credentials : {}) } });
    const closed = once(child, "close");
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.stderr.on("data", (chunk) => { output += chunk; });
    try {
      for (let attempt = 0; attempt < 100 && !output.includes("Swagger UI listening") && child.exitCode === null; attempt++) {
        await delay(50);
      }
      assert.match(output, /Swagger UI listening/);
      await check(output);
    } finally {
      child.kill();
      await closed;
    }
  }
  const chat = (model: string) => fetch(`http://127.0.0.1:${apiPort}/generate/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages }),
    signal: AbortSignal.timeout(5000),
  });
  async function expectLocal(model: string) {
    const count = requests.length;
    const response = await chat(model);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { content: localText });
    assert.equal(requests.length, count);
  }

  await launch([], true, async (output) => {
    assert.doesNotMatch(output, /Bedrock enabled/);
    await expectLocal(modelId);
  });
  await writeFile(join(cwd, "config/dev.local.json"), JSON.stringify({
    models: [{ id: modelId, provider: "bedrock" }],
  }));
  for (const count of [1, 2]) {
    await launch([], true, async (output) => {
      assert.match(output, /Bedrock enabled for amazon.*may incur charges[\s\S]*Inference Gateway listening/);
      await expectLocal(otherModelId);
      const response = await chat(modelId);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { content: "Bedrock fixture" });
      assert.equal(requests.length, count);
      const request = requests[count - 1];
      assert.equal(decodeURIComponent(request.path ?? ""), `/model/${modelId}/converse`);
      assert.match(request.authorization ?? "", /Credential=TESTACCESSKEY\//);
      assert.equal(request.token, "fixture-token");
      assert.deepEqual(request.body, { messages: [{ role: "user", content: [{ text: "Hello" }] }] });
    });
  }
  await launch(["--no-aws"], true, async (output) => {
    assert.doesNotMatch(output, /Bedrock enabled/);
    await expectLocal(modelId);
  });
  await launch([], false, async () => {
    await expectLocal(otherModelId);
    const response = await chat(modelId);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      error: "Bedrock credentials are unavailable. Configure developer AWS credentials and try again.",
    });
    assert.equal(requests.length, 2);
  });
});
