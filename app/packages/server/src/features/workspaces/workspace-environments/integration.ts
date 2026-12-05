import type {
  EnvironmentRunInput,
  EnvironmentConnectionPort,
  EnvironmentRepositoryPort,
} from "./ports.js";
import type {
  EnvironmentScope,
  WorkspaceEnvironmentsResponse,
} from "@getpaseo/protocol/workspace-environments";
import type { SessionInboundMessage } from "../../../server/messages.js";
import { createEnvironmentRepositoryPort } from "./repository.js";
import { createEnvironmentCommandRunner } from "./runner.js";
import { WorkspaceEnvironmentsService } from "./service.js";
import {
  createWorkspaceEnvironmentsSession,
  type WorkspaceEnvironmentsSessionOptions,
} from "./session.js";
import { FileEnvironmentStore } from "./store.js";

export interface WorkspaceEnvironmentHostOptions {
  runtimeDirectory: string;
  repository: EnvironmentRepositoryPort | Parameters<typeof createEnvironmentRepositoryPort>[0];
  connections: EnvironmentConnectionPort;
  environment(input: EnvironmentRunInput): Promise<NodeJS.ProcessEnv>;
}

/** Construct once in host composition, await initialize before advertising capability. */
export function createWorkspaceEnvironmentHost(options: WorkspaceEnvironmentHostOptions) {
  const repository =
    "read" in options.repository
      ? options.repository
      : createEnvironmentRepositoryPort(options.repository);
  const service = new WorkspaceEnvironmentsService({
    repository,
    connections: options.connections,
    store: new FileEnvironmentStore(options.runtimeDirectory),
    runner: createEnvironmentCommandRunner({ environment: options.environment }),
  });
  return {
    service,
    initialize: () => service.initialize(),
    createSession: (session: Omit<WorkspaceEnvironmentsSessionOptions, "service">) =>
      createWorkspaceEnvironmentsSession({ ...session, service }),
    dispose: () => service.dispose(),
  };
}

type WorkspaceEnvironmentsSessionHost = Pick<
  ReturnType<typeof createWorkspaceEnvironmentHost>,
  "createSession"
>;

export type WorkspaceEnvironmentsRequestMessage = Extract<
  SessionInboundMessage,
  { type: "workspace.environments.request" }
>;

export interface WorkspaceEnvironmentsSessionHandlerPorts {
  /** The host service, absent when workspace environments are unavailable on this computer. */
  host: WorkspaceEnvironmentsSessionHost | undefined;
  sessionId: string;
  /** daemon.manage plus workspace.write, checked before parsing or dispatch. */
  authorized: () => boolean;
  /** The request's workspace belongs to its project and both are active. */
  authorizeScope: (scope: EnvironmentScope) => Promise<boolean>;
  emit: (response: WorkspaceEnvironmentsResponse) => void;
}

export interface WorkspaceEnvironmentsSessionHandler {
  /** True when this computer serves workspace environments at all. */
  available(): boolean;
  /** Current session authority, including revocation on a still-open socket. */
  allows(): boolean;
  handles(message: { type: string }): boolean;
  dispatch(message: SessionInboundMessage): Promise<void> | undefined;
  /** Idempotent; cleanup does not require current grants. */
  dispose(): Promise<void>;
}

/**
 * Routes `workspace.environments.request` to one lazily created per-session handler. The session
 * keeps identity and authority; this module owns the message boundary and disposal.
 */
export function createWorkspaceEnvironmentsSessionHandler(
  ports: WorkspaceEnvironmentsSessionHandlerPorts,
): WorkspaceEnvironmentsSessionHandler {
  let session: ReturnType<WorkspaceEnvironmentsSessionHost["createSession"]> | undefined;
  let disposed = false;

  return {
    available: () => !!ports.host,
    allows: () => ports.authorized(),
    handles: (message) => message.type === "workspace.environments.request" && !!ports.host,
    dispatch(message) {
      if (message.type !== "workspace.environments.request" || !ports.host) return undefined;
      session ??= ports.host.createSession({
        sessionId: ports.sessionId,
        authorized: () => ports.authorized(),
        authorizeScope: (scope) => ports.authorizeScope(scope),
        authorizedNow: () => ports.authorized(),
        emit: (response) => ports.emit(response),
      });
      return session.handle(message);
    },
    async dispose() {
      if (disposed) return;
      disposed = true;
      await session?.dispose().catch(() => undefined);
    },
  };
}
