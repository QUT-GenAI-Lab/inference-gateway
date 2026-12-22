import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { BedrockProvider } from "../src/lib/bedrock-provider";
import { ProviderNotReadyError } from "../src/lib/provider";

export class LocalBedrockProvider extends BedrockProvider {
  constructor(private readonly runtime = new BedrockRuntimeClient({})) {
    super(runtime);
  }

  override async isReady(): Promise<boolean> {
    try {
      await this.runtime.config.region();
    } catch {
      throw new ProviderNotReadyError("Bedrock region is unavailable. Set AWS_REGION or configure your AWS profile.");
    }
    try {
      await this.runtime.config.credentials();
    } catch {
      throw new ProviderNotReadyError("Bedrock credentials are unavailable. Configure developer AWS credentials and try again.");
    }
    return true;
  }
}
