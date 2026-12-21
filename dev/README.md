# Gateway local development

Run these commands from the gateway repository root. Local startup requires
Node.js and npm.

```sh
npm ci
npm run dev
```

The API and Swagger UI listen on loopback. The server restarts when you edit
its TypeScript sources. Set `GATEWAY_PORT` and `GATEWAY_DOCS_PORT` to use
alternate ports. Press Ctrl+C to stop both listeners.

- Check keyless health with `curl http://localhost:3000/health`.
- Open [Swagger UI](http://localhost:3001) and use **Try it out** on
  `GET /health`. It sends a keyless request to `http://localhost:3000`.
- To verify automatic refresh, edit the response description in
  `src/routes/health.ts`. The open Swagger tab refreshes when the schema
  changes. Revert the edit after checking.

Models without a configured provider use the fixture providers in
`mock-providers.ts`. Both image formats are stored in `fixtures/`.
See the [gateway README](../README.md#local-development) for the mock responses.

## Run the gateway in Docker Compose

From a standalone gateway checkout with Docker Compose v2.20 or later, run:

```sh
docker compose up --build
```

The API and Swagger UI are published only on host loopback, at
[localhost:3000](http://localhost:3000) and [localhost:3001](http://localhost:3001).
Set `GATEWAY_PORT` and `GATEWAY_DOCS_PORT` before starting to change the host ports.
The Swagger document and CORS settings use those published ports. Source and
configuration changes restart the listeners. Swagger refreshes when the schema
changes. Rebuild after changing npm dependencies. Press Ctrl+C to stop, then run
`docker compose down` to remove the containers and network.

Compose starts the gateway alone by default and reads the same
`config/dev.json` as native startup. For mock inference, use an empty `models`
array. The smoke test does this in an isolated Compose project without editing
your configuration or downloading model weights. With the host's npm
dependencies installed and the chosen ports free, run:

```sh
sh dev/test-compose.sh
```

### Connect model endpoints from Compose

Use Compose service names and container port 8000 for managed models. For
Stable Diffusion, change its configured `baseUrl` to
`http://stable-diffusion:8000`, then run
`docker compose up --build gateway stable-diffusion`. For GPT-2, run
`GPT2_MODEL_URL=http://gpt2:8000 docker compose up --build gateway gpt2`.
For LiquidAI, remove its Ollama mapping and run
`LIQUIDAI_MODEL_URL=http://liquidai:8000 docker compose up --build gateway liquidai`.

For an Ollama server running on the host, use
`http://host.docker.internal:11434/v1` as the chat mappings' base URL. Docker
Desktop provides that hostname. On Linux, Compose maps it to Docker's host
gateway. On Linux, bind the host inference server to the Docker bridge address
so that it can accept container traffic. Keep host inference ports off public
interfaces.

To check host connectivity on either platform, run this command with Ollama
running and confirm the response lists your model. Then send a chat request
through the gateway using a configured model ID.

On the Colima `genai-gateway-cpu` profile, the Compose gateway reached
macOS Ollama at `host.docker.internal:11434` and returned HTTP 200 for a chat
request using the configured LFM model. On the same profile, the gateway
reached `stable-diffusion:8000` by service name and returned a 512 × 512 PNG
in about 28 seconds. Run the host connectivity check above on Docker Desktop
to verify your host setup.

```sh
docker compose exec gateway node -e \
  "fetch('http://host.docker.internal:11434/v1/models').then(async r => { if (!r.ok) throw Error(r.status); console.log(await r.json()) })"
```

## Test the local API

A large model is unnecessary for API-only checks such as request validation,
status codes, and response shapes. Use mocks for deterministic results, or use
the small LFM model below to exercise the real chat transport. Use the target
model when checking answer quality or other model-specific behavior.

To run the mock HTTP suite, temporarily set `"models": []` in
`config/dev.json` and leave the managed-model URL environment variables unset.
Start `npm run dev` in one terminal and run `npm run test:integration` in
another. Restore your mappings afterward. Set `GATEWAY_BASE_URL` and
`GATEWAY_DOCS_URL` when testing alternate listener URLs.

## Connect a local chat server

[`config/dev.json`](../config/dev.json) maps every supported gateway chat ID
to the same [LiquidAI LFM2.5-230M GGUF model](https://huggingface.co/LiquidAI/LFM2.5-230M-GGUF)
served by [Ollama](https://docs.ollama.com/api/openai-compatibility) on loopback.
Start Ollama, then install the model and check that its ID is listed.

```sh
ollama pull hf.co/LiquidAI/LFM2.5-230M-GGUF:Q4_K_M
curl --fail http://127.0.0.1:11434/v1/models
```

The gateway uses `http://127.0.0.1:11434/v1` as the base URL.
The model listing uses the `/v1/models` endpoint.

Keep sending the gateway `id` to `POST /generate/chat`. The gateway appends
`/chat/completions` to `baseUrl`, sends the configured upstream `model`, and
returns its text without simulated eco metrics. Requests carry no credentials.
Saving the file restarts the gateway and Swagger listeners. The configuration
must contain unique, supported model IDs and an HTTP(S) base URL for each entry.
An invalid configuration prevents the listeners from starting until corrected.

An OpenAI-compatible server that is unreachable or exceeds the 10-second
request deadline returns HTTP 503.
A malformed response returns HTTP 500.

With the development server stopped, run `npm run test:integration:config` to
exercise startup validation, reload, and upstream errors. The test starts
its own gateway and HTTP fixtures and needs ports 3000 and 3001 free.

## Optional CPU models

The checked-in configuration connects Stable Diffusion to its CPU service on
port 3102. Start it from the gateway root, then run `npm run dev` as usual.

```sh
docker compose -f dev/compose.yaml up --build -d stable-diffusion
```

The first start downloads public weights into a persistent Compose volume.
Check `http://127.0.0.1:3102/health` for readiness, then send requests to
`POST /generate/image` with model `stable-diffusion-v1-5/stable-diffusion-v1-5`.
The image route supports PNG and JPEG. A configured CPU model that is starting
or stopped returns HTTP 503. Remove its mapping to restore its mock.

To use the optional LiquidAI container, remove the Ollama mapping for
`liquidai.lfm2.5-230m`, then start the CPU service and point the gateway at it.

```sh
docker compose -f dev/compose.yaml up --build -d liquidai
LIQUIDAI_MODEL_URL=http://127.0.0.1:3100 npm run dev
```

To opt in to the separate GPT-2 next-token service, run:

```sh
docker compose -f dev/compose.yaml up --build -d gpt2
GPT2_MODEL_URL=http://127.0.0.1:3101 npm run dev
```

Stop the services when finished. The named volumes retain downloaded weights.

```sh
docker compose -f dev/compose.yaml stop liquidai stable-diffusion gpt2
```

### Stable Diffusion on Colima

The verified Colima profile uses 8 CPU cores and 20 GiB of RAM. Stable
Diffusion loads its weights in float32 on CPU and ran out of memory in the
3 GiB VM. From the gateway root, create the profile and start the service.

```sh
colima start genai-gateway-cpu --cpus 8 --memory 20 --activate=false
docker --context colima-genai-gateway-cpu compose \
  -p gateway-cpu-verification -f dev/compose.yaml up --build -d stable-diffusion
```

`--activate=false` keeps your active Docker context. The first start
downloads the model weights. Check readiness at
`http://127.0.0.1:3102/health`, then run `npm run dev` on the host. In another
terminal, send an image request through the gateway.

```sh
curl --fail-with-body http://127.0.0.1:3000/generate/image \
  -H 'Content-Type: application/json' \
  -H 'Accept: image/png' \
  --data '{
    "model": "stable-diffusion-v1-5/stable-diffusion-v1-5",
    "prompt": "A red apple on a wooden table in soft daylight",
    "dimensions": { "width": 512, "height": 512 },
    "config": { "num_inference_steps": 8 },
    "seed": 42
  }' \
  --output stable-diffusion.png
file stable-diffusion.png
```

The verified request returned HTTP 200 and a 512 × 512 PNG in about
30 seconds. To check that the Compose service handled the request, look
for `POST /invoke` with HTTP 200 in its logs.

```sh
docker --context colima-genai-gateway-cpu compose \
  -p gateway-cpu-verification -f dev/compose.yaml logs --tail 20 stable-diffusion
```

Stop the service with this command to keep the downloaded weights.

```sh
docker --context colima-genai-gateway-cpu compose \
  -p gateway-cpu-verification -f dev/compose.yaml stop stable-diffusion
```
