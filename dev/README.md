# Gateway local development

Run these commands from the gateway repository root. Local startup requires
Node.js and npm.

```sh
npm ci
npm run dev
```

The API and Swagger UI listen on loopback. The server restarts when you edit
its TypeScript sources. Press Ctrl+C to stop both listeners.

- Check keyless health with `curl http://localhost:3000/health`.
- Open [Swagger UI](http://localhost:3001) and use **Try it out** on
  `GET /health`. It sends a keyless request to `http://localhost:3000`.
- To verify automatic refresh, edit the response description in
  `src/routes/health.ts`. The open Swagger tab refreshes when the schema
  changes. Revert the edit after checking.

The local server uses the fixture providers in `mock-providers.ts` for chat,
image and next-token requests. Both image formats are stored in `fixtures/`.
See the [gateway README](../README.md#local-development) for the mock responses.

With the server running in a separate terminal, run `npm run test:integration`
to execute the HTTP tests in `test/integration/`.
Set `GATEWAY_BASE_URL` and `GATEWAY_DOCS_URL` to test alternate listener URLs.

## Optional CPU models

With Docker Compose running, start both models from the gateway root.

```sh
docker compose -f dev/compose.yaml --profile models up --build -d
```

The first start downloads public weights inside each container. The
`liquidai-cache` and `gpt2-cache` Compose volumes retain the Hugging Face
snapshots across container stops and removals. Model hook source is mounted
read-only from the checkout.

Check readiness at `http://127.0.0.1:3100/health` (LiquidAI) and
`http://127.0.0.1:3101/health` (GPT-2). Once ready, start the host gateway with
the corresponding model URL. Set both URLs to use both models.

```sh
LIQUIDAI_MODEL_URL=http://127.0.0.1:3100 \
GPT2_MODEL_URL=http://127.0.0.1:3101 npm run dev
```

POST to `/generate/chat` using model `liquidai.lfm2.5-230m` or to
`/predict/next-token` to try real inference through the gateway. Each unset URL
leaves that route on its mock. A configured model that is starting or stopped
returns HTTP 503 for an inference request.

```sh
docker compose -f dev/compose.yaml stop liquidai
docker compose -f dev/compose.yaml stop gpt2
```

To smoke-test with real weights, make an inference request to each route,
stop one container, then repeat both requests. The stopped model should return
503 and the running model should still respond. Start it again and repeat with
the other container stopped.
