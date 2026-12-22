import fs from "fs";
import path from "path";
import { app } from "../src/index";
import { createOpenApiDocument } from "../src/openapi";

const args = process.argv.slice(2);
const baseUrl = args[0] || "https://inference.genai-arcade.net";

const spec = createOpenApiDocument(baseUrl, app);

// Write the spec to a file
const OUTPUT_PATH = path.join(__dirname, "..", "public", "swagger.json");
fs.writeFileSync(OUTPUT_PATH, JSON.stringify(spec, null, 2));
console.log(
  `OpenAPI spec generated at ${OUTPUT_PATH}` +
    (baseUrl ? ` with base URL ${baseUrl}` : ""),
);
