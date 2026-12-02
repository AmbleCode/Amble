import type {
  EnvironmentAction,
  EnvironmentCommand,
  EnvironmentConnection,
  EnvironmentScope,
} from "@getpaseo/protocol/workspace-environments";
import type { PersistedEnvironment } from "./store.js";

export interface EnvironmentAccess {
  sessionId: string;
  /** Must check daemon.manage, developer role, active project and workspace grant. */
  authorize(scope: EnvironmentScope): Promise<void>;
  /** Synchronous last-moment check used by the existing owned process launcher. */
  assertCurrent(scope: EnvironmentScope): void;
}

export interface EnvironmentRepositoryPort {
  /** Use the project filesystem gateway. Null means the fixed recipe file is absent. */
  read(scope: EnvironmentScope): Promise<string | null>;
  /** Atomic compare-and-write via the same gateway; never follow a repository symlink outside its scope. */
  compareAndWrite(
    scope: EnvironmentScope,
    expectedHash: string,
    contents: string,
    authorizeCurrent: EnvironmentWriteAuthorization,
  ): Promise<void>;
  /** Resolve the current approved workspace directory; no path comes from an RPC. */
  executionDirectory(scope: EnvironmentScope): Promise<string>;
}
export type EnvironmentWriteAuthorization = (() => Promise<boolean>) & { current(): boolean };

export interface EnvironmentStore {
  list(): Promise<PersistedEnvironment[]>;
  read(scope: EnvironmentScope): Promise<PersistedEnvironment | null>;
  /** Guarded writers must invoke/forward assertCurrent immediately before atomic commit. */
  write(record: PersistedEnvironment, options?: { assertCurrent?(): void }): Promise<void>;
}

export interface EnvironmentRunInput {
  command: EnvironmentCommand;
  cwd: string;
  context: {
    schemaVersion: 1;
    scope: EnvironmentScope;
    runtimeId: string;
    operationId: string;
    action: EnvironmentAction;
    resourceId?: string;
  };
  signal: AbortSignal;
  beforeSpawn(): void;
}
export interface EnvironmentRunResult {
  exitCode: number | null;
  stdout: string;
  /** True for cancellation, timeout, unconfirmed process cleanup or output overflow. */
  uncertain: boolean;
}
export interface EnvironmentRunner {
  run(input: EnvironmentRunInput): Promise<EnvironmentRunResult>;
}

export interface EnvironmentConnectionPort {
  /** Admit host-known active scope and strict nonsecret descriptor policy. Does not prove a client saved ID exists or connect/pair. */
  validate(scope: EnvironmentScope, connection: EnvironmentConnection): Promise<void>;
}
