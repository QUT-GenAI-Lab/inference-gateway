import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type RequestListener } from "node:http";
import { test } from "node:test";
import { serve } from "@hono/node-server";
import { createLocalChatProvider, createLocalNextTokenProvider } from "../../dev/model-providers";
import { ApiErrorSchema, NextTokenSchema } from "../../src/lib/provider";
import { createGateway } from "../../src/app";
import { createGenerateRoute } from "../../src/routes/generate";
import { createPredictRoute } from "../../src/routes/predict";

async function listen(handler: RequestListener) {
  const server = createServer(handler).listen(0, "127.0.0.1");
  await once(server, "listening");
  return server;
}

function url(server: Pick<ReturnType<typeof createServer>, "address">) {
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return `http://127.0.0.1:${address.port}`;
}

test("configured CPU models respond independently and report unavailable endpoints", async (t) => {
  const chat = await listen((request, response) => {
    response.setHeader("Content-Type", "application/json");
    if (request.url === "/health") {
      response.end('{"status":"ready"}');
      return;
    }
    request.setEncoding("utf-8").once("data", (body) => {
      response.end(JSON.stringify({ content: JSON.parse(body).messages[0].content }));
    });
  });
  t.after(() => chat.close());

  const gpt2 = await listen((request, response) => {
    response.setHeader("Content-Type", "application/json");
    if (request.url === "/health") {
      response.end('{"status":"ready"}');
      return;
    }
    request.setEncoding("utf-8").once("data", (body) => {
      const { text, top_k } = JSON.parse(body);
      response.end(JSON.stringify({
        tokens: [{ rank: top_k, token_id: 0, token: text, display: text,
          probability: 0.5, percentage: 50, logprob: Math.log(0.5) }],
      }));
    });
  });
  t.after(() => gpt2.close());

  const chatProvider = createLocalChatProvider(url(chat));
  const tokenProvider = createLocalNextTokenProvider(url(gpt2));
  const app = createGateway(
    createGenerateRoute(() => chatProvider, () => undefined),
    createPredictRoute(() => tokenProvider),
    { origin: [] },
  );
  const gateway = serve({ hostname: "127.0.0.1", port: 0, fetch: app.fetch });
  t.after(() => gateway.close());
  await once(gateway, "listening");

  const post = (path: string, input: object) => fetch(new URL(path, url(gateway)), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(5000),
  });
  const generate = () => post("/generate/chat", {
    model: "liquidai.lfm2.5-230m",
    messages: [{ role: "user", content: "Hello" }],
  });
  const predict = () => post("/predict/next-token", { text: "hello", top_k: 1 });

  const generated = await generate();
  assert.equal(generated.status, 200);
  assert.deepEqual(await generated.json(), { content: "Hello" });

  chat.close();
  const stoppedChat = await generate();
  assert.equal(stoppedChat.status, 503);
  assert.deepEqual(await stoppedChat.json(), {
    error: "Local model liquidai.lfm2.5-230m is unavailable. Check that its container is running.",
  });

  const predicted = await predict();
  assert.equal(predicted.status, 200);
  assert.equal(NextTokenSchema.output.parse(await predicted.json()).tokens[0].token, "hello");

  gpt2.close();
  const stoppedGpt2 = await predict();
  assert.equal(stoppedGpt2.status, 503);
  assert.match(ApiErrorSchema.parse(await stoppedGpt2.json()).error.message, /Local model GPT-2/);
});
