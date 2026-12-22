import { z } from "zod";
import { ProviderNotReadyError, type GenerateChatProvider } from "../src/lib/provider";

const completion = z.object({
  choices: z.tuple([z.object({ message: z.object({ content: z.string() }) })]).rest(z.unknown()),
});

export function createOpenAIChatProvider(baseUrl: string, model: string): GenerateChatProvider {
  const url = new URL(baseUrl);
  url.pathname = url.pathname.replace(/\/+$/, "") + "/chat/completions";

  return {
    isReady: async () => true,
    async generateChat({ system, messages }) {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          stream: false,
          messages: system === undefined ? messages : [{ role: "system", content: system }, ...messages],
        }),
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      }).catch(() => {
        throw new ProviderNotReadyError("Local chat server is unreachable or timed out.");
      });
      if (!response.ok) {
        await response.body?.cancel();
        if (response.status === 503) throw new ProviderNotReadyError("Local chat server is unavailable.");
        throw new Error(`Local chat server returned HTTP ${response.status}`);
      }
      // The request deadline also applies while reading the response body.
      const data: unknown = await response.json().catch((error: unknown) => {
        if (error instanceof Error && error.name === "AbortError") {
          throw new ProviderNotReadyError("Local chat server timed out.");
        }
        throw error;
      });
      return { content: completion.parse(data).choices[0].message.content };
    },
  };
}
