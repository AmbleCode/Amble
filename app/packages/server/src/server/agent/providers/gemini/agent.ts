import type {
  AgentSession,
  AgentSessionConfig,
  AgentLaunchContext,
  AgentPersistenceHandle,
  AgentResumeSessionOptions,
} from "../../agent-sdk-types.js";
import { GenericACPAgentClient } from "../generic-acp-agent.js";
import {
  geminiHome,
  geminiHomeKey,
  geminiAccountError,
  transferGeminiHistory,
  geminiAccountEnv,
  geminiCliIdentity,
} from "./accounts.js";

/** Gemini keeps native authentication in the selected home; ACP owns execution. */
export class GeminiACPAgentClient extends GenericACPAgentClient {
  private readonly accountOptions: ConstructorParameters<typeof GenericACPAgentClient>[0] & {
    knownHomes: () => readonly string[];
  };
  constructor(
    accountOptions: ConstructorParameters<typeof GenericACPAgentClient>[0] & {
      knownHomes: () => readonly string[];
    },
  ) {
    super(accountOptions);
    this.accountOptions = accountOptions;
  }
  private selectedHome(launch?: AgentLaunchContext): string {
    return geminiHome({ ...process.env, ...launch?.env, ...this.accountOptions.env });
  }
  private pinnedLaunch(home: string, launch?: AgentLaunchContext): AgentLaunchContext | undefined {
    if (!launch) return undefined;
    const native = geminiCliIdentity({ ...process.env, ...this.accountOptions.env });
    return {
      ...launch,
      env: { ...launch.env, ...(native ? geminiAccountEnv(home) : { GEMINI_CLI_HOME: home }) },
    };
  }
  private bindHome<T extends AgentSession>(session: T, home: string): T {
    const describe = session.describePersistence.bind(session);
    session.describePersistence = () => {
      const handle = describe();
      return (
        handle && {
          ...handle,
          metadata: { ...handle.metadata, geminiHomeKey: geminiHomeKey(home) },
        }
      );
    };
    return session;
  }
  override async createSession(
    config: AgentSessionConfig,
    launch?: AgentLaunchContext,
  ): Promise<AgentSession> {
    const home = this.selectedHome(launch);
    const pinned = this.pinnedLaunch(home, launch);
    return this.bindHome(await super.createSession(config, pinned), home);
  }
  override async resumeSession(
    handle: AgentPersistenceHandle,
    overrides?: Partial<AgentSessionConfig>,
    launch?: AgentLaunchContext,
    options?: AgentResumeSessionOptions,
  ): ReturnType<GenericACPAgentClient["resumeSession"]> {
    const home = this.selectedHome(launch);
    const pinned = this.pinnedLaunch(home, launch);
    const origin = handle.metadata?.geminiHomeKey;
    if (origin === undefined || origin === geminiHomeKey(home))
      return this.bindHome(await super.resumeSession(handle, overrides, pinned, options), home);
    let blank: AgentSession | undefined;
    try {
      const cwd = overrides?.cwd ?? handle.metadata?.cwd;
      if (typeof origin !== "string" || typeof cwd !== "string") throw geminiAccountError();
      blank = await super.createSession(
        { ...handle.metadata, ...overrides, provider: "acp", cwd },
        pinned,
      );
      const target = blank.describePersistence();
      if (!target) throw geminiAccountError();
      await blank.close();
      blank = undefined;
      await transferGeminiHistory({
        knownHomes: this.accountOptions.knownHomes(),
        sourceKey: origin,
        sourceId: handle.sessionId,
        selectedHome: home,
        targetId: target.sessionId,
        cwd,
      });
      return this.bindHome(await super.resumeSession(target, overrides, pinned, options), home);
    } catch {
      await blank?.close().catch(() => {});
      throw geminiAccountError();
    }
  }
}
