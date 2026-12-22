import {
  GenerateChatSchema,
  GenerateImageSchema,
  type GenerateImageProvider,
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
    async invoke(input: object, accept = "application/json") {
      const response = await fetch(invokeUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: accept },
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(120_000),
      }).catch(() => { throw unavailable(); });
      if (!response.ok) {
        await response.body?.cancel();
        if (response.status === 503) throw unavailable();
        throw new Error(`Local model ${model} returned HTTP ${response.status}`);
      }
      return response;
    },
  };
}

export function createLocalChatProvider(url: string): GenerateChatProvider {
  const client = modelClient(url, "liquidai.lfm2.5-230m");
  return {
    isReady: client.isReady,
    async generateChat(input) {
      return GenerateChatSchema.output.parse(await (await client.invoke(input)).json());
    },
  };
}

export function createLocalNextTokenProvider(url: string): NextTokenProvider {
  const client = modelClient(url, "GPT-2");
  return {
    isReady: client.isReady,
    async predictNextToken(input) {
      return NextTokenSchema.output.parse(await (await client.invoke(input)).json());
    },
  };
}

export function createLocalImageProvider(url: string, id: string): GenerateImageProvider {
  const client = modelClient(url, id);
  return {
    isReady: client.isReady,
    async generateImage(input, accept) {
      const response = await client.invoke(input, accept);
      const contentType = response.headers.get("Content-Type")?.split(";")[0];
      if (contentType !== accept) {
        await response.body?.cancel();
        throw new Error(`Local image model returned an unexpected media type: ${contentType}`);
      }
      return GenerateImageSchema.output.parse({ bytes: new Uint8Array(await response.arrayBuffer()), contentType });
    },
  };
}
