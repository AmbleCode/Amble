import type { OpencodeClient } from "@opencode-ai/sdk/v2/client";
import type { OpenCodeServerAcquisition } from "../../server/agent/providers/opencode/server-manager.js";
import {
  checkedOpenCodeSession,
  createOpenCodeContinuationResolver,
  openCodeAccountError,
  openCodeDataHome,
  openCodeHomeKey,
  type OpenCodeContinuationResolver,
} from "../../server/agent/providers/opencode/accounts.js";
import type {
  OpenCodeSnapshotIdentity,
  OpenCodeSnapshotLinker,
} from "../../server/agent/providers/opencode/snapshot-link.js";

import type { OpenCodeEventSource } from "../../server/agent/providers/opencode/event-consumer.js";
import type { LaunchWrap } from "../../utils/launch-wrap.js";

export interface OpenCodeServerConnection {
  client: OpencodeClient;
  events: OpenCodeEventSource;
  environment: Record<string, string>;
  url: string;
  release: () => Promise<void>;
}

export interface OpenCodeContinuationDeps {
  managed: boolean;
  continuationResolver?: OpenCodeContinuationResolver;
  snapshotLinker?: OpenCodeSnapshotLinker;
  createClient: (options: { baseUrl: string; directory: string }) => OpencodeClient;
  acquireDedicated: (
    env: Record<string, string>,
    wrap?: LaunchWrap,
  ) => Promise<OpenCodeServerAcquisition>;
}

/**
 * Resolves the original account of a saved OpenCode conversation and links the
 * selected account's native snapshot before a continuation starts.
 */
export class OpenCodeContinuationRuntime {
  constructor(private readonly deps: OpenCodeContinuationDeps) {}

  /** The configured resolver, or one that reads the known native home. */
  resolver(env: NodeJS.ProcessEnv): OpenCodeContinuationResolver {
    return (
      this.deps.continuationResolver ?? createOpenCodeContinuationResolver(() => [{ env }])
    );
  }

  async resolveOrigin(
    originKey: unknown,
    sessionId: string,
    cwd: string,
    selectedEnv: NodeJS.ProcessEnv,
  ): Promise<Awaited<ReturnType<OpenCodeContinuationResolver>> | undefined> {
    const { managed } = this.deps;
    if (managed && typeof originKey !== "string") throw openCodeAccountError();
    if (originKey === undefined) return undefined;
    if (typeof originKey !== "string") throw openCodeAccountError();
    const resolver =
      this.deps.continuationResolver ??
      createOpenCodeContinuationResolver(() => [{ env: selectedEnv }]);
    const origin = await resolver({ homeKey: originKey, sessionId, cwd }).catch(() => {
      throw openCodeAccountError();
    });
    if (openCodeHomeKey(origin.dataHome) === openCodeHomeKey(openCodeDataHome(selectedEnv)))
      return undefined;
    if (
      !this.deps.snapshotLinker ||
      !origin.env.LYRE_OPENCODE_ACCOUNT_HOME ||
      !selectedEnv.LYRE_OPENCODE_ACCOUNT_HOME
    )
      throw openCodeAccountError(true);
    return origin;
  }

  toConnection(
    acquisition: OpenCodeServerAcquisition,
    directory: string,
  ): OpenCodeServerConnection {
    return {
      client: this.deps.createClient({ baseUrl: acquisition.server.url, directory }),
      events: acquisition.events,
      environment: acquisition.environment,
      url: acquisition.server.url,
      release: acquisition.release,
    };
  }

  async connect(
    cwd: string,
    selectedEnv: NodeJS.ProcessEnv,
    origin: Awaited<ReturnType<OpenCodeContinuationResolver>>,
    sessionId: string,
    /** Both continuation servers start behind the session's launch wrap. */
    wrap?: LaunchWrap,
  ): Promise<OpenCodeServerConnection> {
    let source: OpenCodeServerAcquisition | undefined;
    let target: OpenCodeServerAcquisition | undefined;
    try {
      source = await this.deps.acquireDedicated(stringEnvironment(origin.env), wrap);
      const originClient = this.deps.createClient({
        baseUrl: source.server.url,
        directory: cwd,
      });
      const originIdentity = await this.nativeSnapshotIdentity(originClient, sessionId, cwd);
      target = await this.deps.acquireDedicated(
        stringEnvironment({ ...selectedEnv, OPENCODE_DB: origin.database }),
        wrap,
      );
      const connection = this.toConnection(target, cwd);
      const selectedIdentity = await this.nativeSnapshotIdentity(
        connection.client,
        sessionId,
        cwd,
      );
      await this.deps.snapshotLinker!({
        originKey: openCodeHomeKey(openCodeDataHome(origin.env)),
        selectedKey: openCodeHomeKey(openCodeDataHome(selectedEnv)),
        sessionId,
        cwd,
        origin: originIdentity,
        selected: selectedIdentity,
      });
      return connection;
    } catch {
      await target?.release();
      throw openCodeAccountError();
    } finally {
      await source?.release();
    }
  }

  private async nativeSnapshotIdentity(
    client: OpencodeClient,
    sessionId: string,
    cwd: string,
  ): Promise<OpenCodeSnapshotIdentity> {
    const [session, project, nativePath] = await Promise.all([
      client.session.get({ sessionID: sessionId, directory: cwd }),
      client.project.current({ directory: cwd }),
      client.path.get({ directory: cwd }),
    ]);
    if (
      session.error ||
      !session.data ||
      project.error ||
      !project.data ||
      nativePath.error ||
      !nativePath.data
    )
      throw openCodeAccountError();
    await checkedOpenCodeSession(session.data, sessionId, cwd);
    return { session: session.data, project: project.data, worktree: nativePath.data.worktree };
  }
}

function stringEnvironment(env: NodeJS.ProcessEnv): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
  );
}
