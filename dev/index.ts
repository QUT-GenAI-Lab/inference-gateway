import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { createDevDocs } from "./swagger";
import { app } from "../src/index";

const hostname = "127.0.0.1";
const apiPort = 3000;
const docsPort = 3001;
const apiUrl = `http://localhost:${apiPort}`;
const docsUrl = `http://localhost:${docsPort}`;

const localApi = new Hono();
localApi.use("*", cors({
  origin: [docsUrl, `http://${hostname}:${docsPort}`],
  allowMethods: ["GET", "POST"],
  allowHeaders: ["Content-Type"],
}));
// Only forward health to the shared app until local providers are available.
localApi.get("/health", (c) => app.fetch(c.req.raw));
localApi.on("POST", ["/generate/*", "/predict/*"], (c) =>
  c.json({ error: "Inference is unavailable in local development." }, 503));

const docs = createDevDocs(apiUrl);
serve({ hostname, port: apiPort, fetch: localApi.fetch },
  () => console.log(`Inference Gateway listening on ${apiUrl}`));
serve({ hostname, port: docsPort, fetch: docs.fetch },
  () => console.log(`Swagger UI listening on ${docsUrl}`));
