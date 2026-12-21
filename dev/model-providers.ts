import {
  GenerateChatSchema,
  NextTokenSchema,
  ProviderNotReadyError,
  type GenerateChatProvider,
  type NextTokenProvider,
} from "../src/lib/provider";

function modelClient(baseUrl: string, model: string) {
  const healthUrl = new URL("/health", baseUrl);
  const invokeUrl = new URL("/invoke", baseUrl);
  const unavailable = () =>
    new ProviderNotReadyError(`Local model ${model} is unavailable. Check that its container is running.`);

  return {
    async isReady() {
      try {
        const response = await fetch(healthUrl, { signal: AbortSignal.timeout(2000) });
        await response.body?.cancel();
        if (response.ok) return true;
      } catch {
        throw unavailable();
      }
      throw unavailable();
    },
    async invoke(input: object): Promise<unknown> {
      const response = await fetch(invokeUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(120_000),
      }).catch(() => { throw unavailable(); });
      if (!response.ok) {
        await response.body?.cancel();
        if (response.status === 503) throw unavailable();
        throw new Error(`Local model ${model} returned HTTP ${response.status}`);
      }
      return response.json();
    },
  };
}

export function createLocalChatProvider(url: string): GenerateChatProvider {
  const client = modelClient(url, "liquidai.lfm2.5-230m");
  return {
    isReady: client.isReady,
    async generateChat(input) {
      return GenerateChatSchema.output.parse(await client.invoke(input));
    },
  };
}

export function createLocalNextTokenProvider(url: string): NextTokenProvider {
  const client = modelClient(url, "GPT-2");
  return {
    isReady: client.isReady,
    async predictNextToken(input) {
      return NextTokenSchema.output.parse(await client.invoke(input));
    },
  };
}
