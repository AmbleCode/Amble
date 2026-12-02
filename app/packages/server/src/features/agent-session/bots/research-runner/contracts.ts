import type { SongResearchStatus, SongResearchTarget } from "@getpaseo/protocol/song-research";
import type { BotsKnowledgeToolPort } from "../knowledge/index.js";
import type { SourceWorkerDependencies } from "../../../models/remote-models/index.js";
import type { ParallelReadPort } from "../../../../integrations/parallel/index.js";

export interface BotsResearchAccess {
  ownerId: string;
  actor: "owner";
  /** Trusted synchronous live connection/owner fence for final native provider dispatch. */
  current(): boolean;
  authorize(): Promise<boolean>;
  authorizeAgent?(agentId: string): Promise<boolean>;
}
export interface BotsResearchLease {
  readonly signal: AbortSignal;
  assertCurrent(): Promise<void>;
  release(): void;
}
export interface BotsResearchConfiguration {
  /** Changes with model accounts/configuration and registered search servers, including credentials. */
  revision: string;
  models: SongResearchStatus["models"];
  searchServers: SongResearchStatus["searchServers"];
}
export interface BotsResearchRunnerPorts {
  serverId: string;
  knowledge: BotsKnowledgeToolPort;
  agentScope(agentId: string): Promise<{ workspaceId: string } | null>;
  configuration(): Promise<BotsResearchConfiguration>;
  /** Synchronous final pre-dispatch generation fence owned by the configuration owner. */
  configurationCurrent(revision: string): boolean;
  beginOperation(agentId: string, signal?: AbortSignal): Promise<BotsResearchLease>;
  /** The existing registered MCP broker resolves credentials internally. */
  search(server: string, revision: string, target: SongResearchTarget): ParallelReadPort;
  /** Existing canonical provider owner. Never a new provider/runtime in this feature. */
  source(assertCurrent: () => void): SourceWorkerDependencies;
  /** Atomically reserves a run before external work. Used IDs survive host restart. */
  reserveRun(ownerId: string, runId: string): Promise<void>;
}
export class BotsResearchRunnerError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "SongResearchRunnerError";
  }
}
