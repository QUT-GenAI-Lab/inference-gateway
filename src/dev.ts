import { serve } from "@hono/node-server";
import { app } from "./index";

const hostname = "127.0.0.1";
const port = 3000;

serve({
  hostname,
  port,
  fetch(request) {
    const { pathname } = new URL(request.url);
    // Only forward health to the shared app until local providers are available.
    if (pathname === "/health" && request.method === "GET") {
      return app.fetch(request);
    }
    if (
      request.method === "POST" &&
      (pathname.startsWith("/generate/") || pathname.startsWith("/predict/"))
    ) {
      return Response.json({ error: "Inference is unavailable in local development." }, {
        status: 503,
      });
    }
    return new Response("Not Found", { status: 404 });
  },
}, () => console.log(`Inference Gateway listening on http://${hostname}:${port}`));
