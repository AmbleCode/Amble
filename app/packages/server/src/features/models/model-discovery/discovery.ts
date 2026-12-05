import type {
  ModelServerDiscoveryCandidate as ProtocolCandidate,
  ModelServerDiscoveryResult as ProtocolResult,
} from "@getpaseo/protocol/model-server-discovery";
import {
  createModelServerDiscoveryEnvironment,
  discoverModelServers,
  MODEL_DISCOVERY_MAX_MODEL_IDS,
  type ModelServerDiscoveryEnvironment,
  type ModelServerDiscoveryInput,
  type ModelServerDiscoveryResult,
} from "../../../integrations/model-server-discovery/index.js";

export interface ModelDiscoveryDependencies {
  environment?: ModelServerDiscoveryEnvironment;
  discover?: typeof discoverModelServers;
}

/**
 * Host-side dispatcher for bounded, opt-in model-server discovery. It only proposes
 * endpoints: it has no dependency on the config store, so it cannot save a provider,
 * grant access or start a server.
 */
export class ModelServerDiscovery {
  constructor(private readonly dependencies: ModelDiscoveryDependencies = {}) {}

  async discover(input: ModelServerDiscoveryInput = {}): Promise<ProtocolResult> {
    const run = this.dependencies.discover ?? discoverModelServers;
    const environment = this.dependencies.environment ?? createModelServerDiscoveryEnvironment();
    const result: ModelServerDiscoveryResult = await run(environment, input);
    return {
      candidates: result.candidates.map(
        (candidate): ProtocolCandidate => ({
          id: candidate.id,
          address: candidate.address,
          baseUrl: candidate.baseUrl,
          host: candidate.host,
          port: candidate.port,
          provider: candidate.provider,
          location: candidate.location,
          source: candidate.source,
          status: candidate.status,
          modelCount: candidate.modelCount,
          modelIds: candidate.models
            .slice(0, MODEL_DISCOVERY_MAX_MODEL_IDS)
            .map((model) => model.modelId),
          ...(candidate.diagnostic ? { diagnostic: candidate.diagnostic } : {}),
        }),
      ),
      diagnostics: result.diagnostics,
      truncated: result.truncated,
      deadlineReached: result.deadlineReached,
      scannedHosts: result.scannedHosts,
    };
  }
}
