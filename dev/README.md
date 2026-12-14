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
