import defaultProfile from "../../../config/dev.json";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

const cli = require.resolve("tsx/cli");
const entry = resolve("dev/index.ts");
const configPath = "config/dev.json";
const overridePath = "config/dev.local.json";
const mapping = {
  id: "meta.llama-3.2-3b-instruct",
  provider: "openai-compatible",
  model: "fixture-model",
  baseUrl: "http://127.0.0.1:11434/v1",
};

test("chat configuration validates, reloads, and reports upstream failures over HTTP", { timeout: 40_000 }, async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), "gateway-chat-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await mkdir(join(cwd, "config"));
  async function configure(models: object[], file = configPath) {
    const path = join(cwd, file);
    await writeFile(path + ".tmp", JSON.stringify(file === configPath ? { ...defaultProfile, models } : { models }));
    await rename(path + ".tmp", path);
  }

  for (const [models, error] of [
    [[mapping, mapping], /Duplicate model IDs/],
    [[{ ...mapping, id: "unknown" }], /"id"/],
    [[{ ...mapping, id: "stable-diffusion-v1-5/stable-diffusion-v1-5" }], /"id"/],
    [[{ ...mapping, baseUrl: "file:///tmp/model" }], /"baseUrl"/],
    [[{ id: mapping.id, provider: "bedrock" }], /"id"/],
  ] as const) {
    await configure([...models]);
    const startup = spawnSync(process.execPath, [cli, entry], { cwd, encoding: "utf8", timeout: 5000 });
    assert.equal(startup.status, 1, startup.stderr);
    assert.match(startup.stderr, error);
    assert.doesNotMatch(startup.stdout, /listening/);
  }

  let failure: "timeout" | "malformed" | undefined;
  const requests: { path: string | undefined; authorization: string | undefined; body: unknown }[] = [];
  let imageInvocations = 0;
  const png = await readFile("dev/fixtures/mock-image.png");
  async function endpoint(content: string) {
    const server = createServer(async (request, response) => {
      if (request.url === "/health") {
        response.end();
        return;
      }
      if (request.url === "/invoke" && request.headers.accept === "image/png") {
        imageInvocations++;
        response.setHeader("Content-Type", "image/png");
        request.resume();
        response.end(png);
        return;
      }
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      requests.push({
        path: request.url,
        authorization: request.headers.authorization,
        body: JSON.parse(Buffer.concat(chunks).toString()),
      });
      if (request.url === "/invoke") {
        response.end(JSON.stringify({ content }));
        return;
      }
      if (failure === "timeout") return;
      response.setHeader("Content-Type", "application/json");
      response.end(JSON.stringify(failure === "malformed" ? { choices: [] }
        : { choices: [{ message: { content } }] }));
    }).listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => {
      server.close();
      server.closeAllConnections();
    });
    const address = server.address();
    assert.ok(address && typeof address === "object");
    return `http://127.0.0.1:${address.port}/v1/`;
  }

  const first = await endpoint("first endpoint");
  const second = await endpoint("second endpoint");
  await configure(defaultProfile.models.map((entry) =>
    entry.id === mapping.id ? { ...mapping, baseUrl: first } : entry,
  ));
  const gateway = spawn(process.execPath, [cli, "watch", "--clear-screen=false", "--include", configPath, "--include", overridePath, entry], { cwd });
  let output = "";
  gateway.stdout.on("data", (chunk) => { output += chunk; });
  gateway.stderr.on("data", (chunk) => { output += chunk; });
  const closed = once(gateway, "close");
  t.after(async () => {
    gateway.kill("SIGTERM");
    await closed;
  });

  async function ready(count: number) {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (output.split("Swagger UI listening").length > count) return;
      await delay(50);
    }
    assert.fail(output);
  }

  const messages = [{ role: "user", content: "Hello" }];
  const chat = (model = mapping.id) => fetch(`http://127.0.0.1:${process.env.GATEWAY_PORT || 3000}/generate/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, system: "Be brief", messages, includeEcoMetrics: true }),
    signal: AbortSignal.timeout(15_000),
  });

  await ready(1);
  const generated = await chat();
  assert.equal(generated.status, 200);
  assert.deepEqual(await generated.json(), { content: "first endpoint" });
  assert.deepEqual(requests[0], {
    path: "/v1/chat/completions",
    authorization: undefined,
    body: {
      model: "fixture-model",
      stream: false,
      messages: [{ role: "system", content: "Be brief" }, ...messages],
    },
  });

  const imageId = "stable-diffusion-v1-5/stable-diffusion-v1-5";
  const lfmId = "liquidai.lfm2.5-230m";
  await configure([
    { ...mapping, baseUrl: second },
    { id: lfmId, provider: "cpu-chat", baseUrl: second },
    { id: imageId, provider: "cpu-image", baseUrl: second },
  ], overridePath);
  await ready(2);
  assert.deepEqual(await (await chat()).json(), { content: "second endpoint" });

  const lfm = await chat(lfmId);
  assert.equal(lfm.status, 200);
  assert.deepEqual(await lfm.json(), { content: "second endpoint" });

  const image = await fetch(`http://127.0.0.1:${process.env.GATEWAY_PORT || 3000}/generate/image`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "image/png" },
    body: JSON.stringify({ model: imageId, prompt: "A tree", dimensions: { width: 512, height: 512 } }),
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(image.status, 200);
  assert.equal(image.headers.get("Content-Type"), "image/png");
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
  assert.equal(imageInvocations, 1);

  failure = "malformed";
  const malformed = await chat();
  assert.equal(malformed.status, 500);
  assert.equal(await malformed.text(), "Chat generation failed.");

  failure = "timeout";
  const timeout = await chat();
  assert.equal(timeout.status, 503);
  assert.match(await timeout.text(), /timed out/);
});
