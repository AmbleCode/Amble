import { statfs } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { MANAGED_OLLAMA_MODELS } from "./managed-model-pins.js";
import { ManagedLocalModelAcquisition } from "./managed-model.js";
import {
  connectLocalModels,
  hasPinnedOllamaModel,
} from "../../../integrations/local-models/index.js";

const OLLAMA_ENDPOINT = "http://127.0.0.1:11434";

export interface ExistingOllamaDependencies {
  fetcher?: typeof fetch;
  availableBytes?: () => Promise<number | null>;
}

/** Uses only the local Ollama service that the user installed and started.
 * It never installs, launches, stops, or changes that service's configuration. */
export class ExistingOllamaModels {
  readonly models: ManagedLocalModelAcquisition;
  private readonly fetcher: typeof fetch;

  constructor(deps: ExistingOllamaDependencies) {
    this.fetcher = deps.fetcher ?? fetch;
    this.models = new ManagedLocalModelAcquisition({
      models: MANAGED_OLLAMA_MODELS,
      runnerEndpoint: () => this.endpoint(),
      availableBytes:
        deps.availableBytes ??
        (async () => {
          const configured = process.env.OLLAMA_MODELS;
          const candidate =
            configured && path.isAbsolute(configured)
              ? configured
              : path.join(homedir(), ".ollama", "models");
          try {
            const disk = await statfs(path.dirname(candidate), { bigint: true });
            return Number(disk.bavail * disk.bsize);
          } catch {
            return null;
          }
        }),
    });
  }

  async endpoint(): Promise<string | null> {
    try {
      const result = await connectLocalModels(
        { address: OLLAMA_ENDPOINT, provider: "ollama" },
        { fetch: this.fetcher, timeoutMs: 1500 },
      );
      return result.servers.some(
        (entry) => entry.provider === "ollama" && entry.status === "connected",
      )
        ? OLLAMA_ENDPOINT
        : null;
    } catch {
      return null;
    }
  }

  async installed(): Promise<boolean> {
    const endpoint = await this.endpoint();
    if (!endpoint) return false;
    try {
      return await hasPinnedOllamaModel(MANAGED_OLLAMA_MODELS[0]!, {
        endpoint,
        signal: AbortSignal.timeout(3000),
        fetcher: this.fetcher,
      });
    } catch {
      return false;
    }
  }

  revoke(owner: string): void {
    this.models.forget(owner);
  }
  close(): Promise<void> {
    return this.models.close();
  }
}
