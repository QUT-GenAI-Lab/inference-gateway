#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

scratch=$(mktemp -d .compose-smoke.XXXXXXXX)
project="gateway-smoke-$$"
compose() {
  LIQUIDAI_MODEL_URL= GPT2_MODEL_URL= docker compose -p "$project" \
    -f compose.yaml -f "$scratch/compose.yaml" "$@"
}

mkdir "$scratch/config"
printf '%s\n' '{"models":[]}' > "$scratch/config/dev.json"
cat > "$scratch/compose.yaml" <<YAML
services:
  gateway:
    volumes:
      - ./$scratch/config:/app/config:ro
YAML

cleanup() {
  compose down --rmi local && rm -r "$scratch"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

compose up --build --wait --wait-timeout 60
GATEWAY_BASE_URL="http://127.0.0.1:${GATEWAY_PORT:-3000}" \
GATEWAY_DOCS_URL="http://127.0.0.1:${GATEWAY_DOCS_PORT:-3001}" \
  node_modules/.bin/tsx --test \
  test/integration/local-gateway.integration.ts \
  test/integration/local-swagger.integration.ts
