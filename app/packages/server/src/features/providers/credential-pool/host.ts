import type { Logger } from "pino";
import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";
import { securityKeychain } from "./claude-keychain.js";
import { accountIsNamed } from "./references.js";
import { CredentialPoolRuntime } from "./runtime.js";
import { CredentialPoolService } from "./service.js";

/**
 * Builds and starts the host's credential pool (ADR-0208). `server/bootstrap.ts` keeps one call;
 * the runtime owns its timer and `runtime.dispose()` stops it.
 */
export function createCredentialPool(input: {
  paseoHome: string;
  configStore: {
    get(): MutableDaemonConfig;
    patchSync(patch: MutableDaemonConfigPatch): MutableDaemonConfig;
  };
  logger: Pick<Logger, "warn" | "debug">;
  agentStoragePath?: string;
  /** Read at request time: both are built after the pool. */
  agents?: () => {
    storage: { listAll(): Promise<ReadonlyArray<{ provider: string }>> };
    manager: { listAgents(): ReadonlyArray<{ provider: string }> };
  };
}): { runtime: CredentialPoolRuntime; service: CredentialPoolService } {
  const runtime = new CredentialPoolRuntime({
    home: input.paseoHome,
    paseoHome: input.paseoHome,
    store: {
      get: () => input.configStore.get(),
      patch: (patch) => input.configStore.patchSync(patch),
    },
    logger: input.logger,
    // Claude Code keeps its sign-in in the Keychain on macOS only.
    ...(process.platform === "darwin" ? { keychainPort: securityKeychain() } : {}),
  });
  runtime.start();
  const isAccountInUse = async (connectionId: string): Promise<boolean> => {
    const agents = input.agents?.();
    if (!agents) return false;
    const uses = (agent: { provider: string }) => agent.provider === connectionId;
    return agents.manager.listAgents().some(uses) || (await agents.storage.listAll()).some(uses);
  };
  const isAccountReferenced = async (connectionId: string): Promise<boolean> =>
    (await isAccountInUse(connectionId)) ||
    (await accountIsNamed({
      paseoHome: input.paseoHome,
      agentStoragePath: input.agentStoragePath,
      config: input.configStore.get(),
      id: connectionId,
    }));
  const service = new CredentialPoolService({ runtime, isAccountInUse, isAccountReferenced });
  return { runtime, service };
}
