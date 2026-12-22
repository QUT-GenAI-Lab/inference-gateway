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

Development reads `config/dev.json`. It uses Ollama for chat, Stable Diffusion
for images and GPT-2 for next-token prediction. Put per-model changes, including GPT-2, in the `models` array of the
Git-ignored `config/dev.local.json`.
Keep model IDs unique within each file.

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

Compose starts the gateway alone. Configure container-reachable endpoints in
the local override before sending inference requests. The smoke test uses mock inference in an isolated Compose project
without editing your configuration or downloading model weights. With the host's npm
dependencies installed and the chosen ports free, run:

```sh
sh dev/test-compose.sh
```

### Connect model endpoints from Compose

In `config/dev.local.json`, set both image mappings to provider `cpu-image`
with base URL `http://stable-diffusion:8000`. Add `{"id":"gpt-2","provider":"cpu","baseUrl":"http://gpt2:8000"}`
to the same array. Start the CPU services
alongside the gateway with `docker compose up --build gateway stable-diffusion gpt2`.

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

Run `npm run test:integration` against a running compatible API. It checks
status codes and response shapes while allowing generated output to vary.
Use `GATEWAY_BASE_URL` to select another server and
`GATEWAY_REQUEST_TIMEOUT_MS` to allow more time for slow models.

For deterministic offline checks, start `npm run dev:test` in another
terminal. This starts the fixture profile from `config/test.json` without
loading developer overrides. It uses the same ports as normal development.
Run the Swagger UI tests separately with `npm run test:integration:docs`.

## Connect a local chat server

Every development chat model uses the same small LiquidAI model in Ollama.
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
must contain unique, supported model IDs and an HTTP(S) base URL for each local
endpoint entry.
An invalid configuration prevents the listeners from starting until corrected.

An OpenAI-compatible server that is unreachable or exceeds the 10-second
request deadline returns HTTP 503.
A malformed response returns HTTP 500.

With the development server stopped, run `npm run test:integration:config` to
exercise startup validation, reload, upstream errors, and Bedrock opt-in using
HTTP fixtures. The suite starts its own gateway and uses ports 3000 and 3001
by default. Set `GATEWAY_PORT` and `GATEWAY_DOCS_PORT` to use other free ports.

## Enable Bedrock for selected chat models

Add a Bedrock entry to the `models` array in `config/dev.local.json`. Each
entry replaces the provider for that gateway model ID.

```json
{
  "models": [
    { "id": "amazon.nova-micro-v1:0", "provider": "bedrock" }
  ]
}
```

Bedrock supports the gateway IDs `amazon.nova-micro-v1:0`,
`google.gemma-3-4b-it`, `openai.gpt-oss-20b-1:0`, and `deepseek.v3-v1:0`.
Choose a region where the selected model is available. For native startup use
the AWS SDK's developer credential chain, such as a signed-in shared AWS
profile or temporary credentials in your shell.

```sh
AWS_PROFILE=my-dev-profile AWS_REGION=us-east-1 npm run dev
```

The gateway prints the enabled model IDs and a cost warning before listening.
Bedrock requests may incur AWS charges. Only a chat request for a selected
Bedrock model resolves AWS credentials. Missing credentials or region return
HTTP 503 with an explanation. Use `npm run dev -- --no-aws` to restore the local Ollama mappings
for selected Bedrock IDs for one run. The saved override still applies on the
next normal launch.

For Docker, explicitly forward scoped temporary credentials from your shell.
Export the session values before running this command. Use a session with
permission to invoke the selected model in the chosen region.

```sh
: "${AWS_ACCESS_KEY_ID:?}" "${AWS_SECRET_ACCESS_KEY:?}" "${AWS_SESSION_TOKEN:?}" "${AWS_REGION:?}" &&
docker compose run --build --rm --service-ports \
  -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_SESSION_TOKEN \
  -e AWS_REGION gateway
```

The standard Compose startup passes no host AWS credentials. Keep credentials
in the shell and out of configuration files and image builds.

## Optional CPU models

Start the CPU backends from the gateway root and run `npm run dev` on the host.

```sh
docker compose -f dev/compose.yaml up --build -d stable-diffusion gpt2
```

Stable Diffusion listens on port 3102 and GPT-2 listens on port 3101. The first
start downloads public weights into persistent Compose volumes. Check each
service's `/health` endpoint before running inference. The gateway returns
HTTP 503 while a configured CPU backend is unavailable.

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
