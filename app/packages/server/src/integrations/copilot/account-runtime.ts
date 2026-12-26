import type {
  AgentLaunchContext,
  AgentPersistenceHandle,
  AgentSession,
  AgentSessionConfig,
} from "../../server/agent/agent-sdk-types.js";
import type { ProviderRuntimeSettings } from "../../server/agent/provider-launch-config.js";
import {
  COPILOT_ACCOUNT_DIAGNOSTICS,
  assertCopilotAccountCommand,
  copilotAccountEnv,
  copilotCommandArgs,
  copilotHome,
  copilotHomeKey,
  copilotNativeFailure,
  type CopilotContinuationResolver,
} from "../../server/agent/providers/copilot/index.js";

/** Coordinates selected-account environment, persistence keys, continuation, and redacted diagnostics for Copilot ACP sessions. */
export class CopilotAccountRuntime {
  readonly selectedAccountHome?: string;
  private readonly provider: string;
  private readonly runtimeSettings?: ProviderRuntimeSettings;
  private readonly continuationResolver?: CopilotContinuationResolver;

  constructor(options: {
    provider: string;
    runtimeSettings?: ProviderRuntimeSettings;
    selectedAccountHome?: string;
    continuationResolver?: CopilotContinuationResolver;
  }) {
    this.provider = options.provider;
    this.runtimeSettings = options.runtimeSettings;
    this.selectedAccountHome = options.selectedAccountHome;
    this.continuationResolver = options.continuationResolver;
  }

  static prepareClientRuntimeSettings(
    runtimeSettings: ProviderRuntimeSettings | undefined,
    selectedAccountHome?: string,
  ): ProviderRuntimeSettings | undefined {
    if (!selectedAccountHome) return runtimeSettings;
    assertCopilotAccountCommand(copilotCommandArgs(runtimeSettings));
    return {
      ...runtimeSettings,
      env: { ...runtimeSettings?.env, ...copilotAccountEnv(selectedAccountHome) },
    };
  }

  private launchContext(context?: AgentLaunchContext): AgentLaunchContext | undefined {
    return this.selectedAccountHome
      ? {
          ...context,
          env: { ...context?.env, ...copilotAccountEnv(this.selectedAccountHome) },
        }
      : context;
  }

  private bindPersistence<S extends AgentSession>(session: S, homeKey: string): S {
    const describe = session.describePersistence.bind(session);
    session.describePersistence = () => {
      const handle = describe();
      return handle
        ? { ...handle, metadata: { ...handle.metadata, copilotHomeKey: homeKey } }
        : null;
    };
    if (this.selectedAccountHome) {
      const subscribe = session.subscribe.bind(session);
      session.subscribe = (callback) =>
        subscribe((event) => {
          if (event.type === "turn_failed")
            callback({
              ...event,
              error: copilotNativeFailure(event.error).message,
              diagnostic: undefined,
            });
          else callback(event);
        });
    }
    return session;
  }

  async createSession(
    config: AgentSessionConfig,
    context: AgentLaunchContext | undefined,
    createBase: (
      config: AgentSessionConfig,
      launchContext?: AgentLaunchContext,
    ) => Promise<AgentSession>,
  ): Promise<AgentSession> {
    const launch = this.launchContext(context);
    const home = copilotHome({ ...process.env, ...this.runtimeSettings?.env, ...launch?.env });
    try {
      return this.bindPersistence(await createBase(config, launch), copilotHomeKey(home));
    } catch (error) {
      if (this.selectedAccountHome) throw copilotNativeFailure();
      throw error;
    }
  }

  async resumeSession<S extends AgentSession>(
    handle: AgentPersistenceHandle,
    overrides: Partial<AgentSessionConfig> | undefined,
    context: AgentLaunchContext | undefined,
    resumeBase: (
      handle: AgentPersistenceHandle,
      overrides?: Partial<AgentSessionConfig>,
      launchContext?: AgentLaunchContext,
    ) => Promise<S>,
  ): Promise<S> {
    const launch = this.launchContext(context);
    const home = copilotHome({ ...process.env, ...this.runtimeSettings?.env, ...launch?.env });
    const originKey = handle.metadata?.copilotHomeKey;
    if (
      (this.continuationResolver && originKey !== undefined) ||
      this.selectedAccountHome ||
      (typeof originKey === "string" && originKey !== copilotHomeKey(home))
    ) {
      if (
        handle.provider !== this.provider ||
        typeof originKey !== "string" ||
        !this.continuationResolver
      )
        throw new Error(
          `${COPILOT_ACCOUNT_DIAGNOSTICS.CONTINUATION_UNAVAILABLE}: Copilot cannot verify the saved conversation. Restore its original account and retry.`,
        );
      const cwd = overrides?.cwd ?? handle.metadata?.cwd;
      if (typeof cwd !== "string")
        throw new Error(
          `${COPILOT_ACCOUNT_DIAGNOSTICS.CONTINUATION_UNAVAILABLE}: Copilot cannot verify the saved conversation. Restore its original account and retry.`,
        );
      await this.continuationResolver({
        homeKey: originKey,
        sessionId: handle.sessionId,
        cwd,
        selectedHome: home,
      });
    }
    try {
      return this.bindPersistence(
        await resumeBase(handle, overrides, launch),
        typeof originKey === "string" ? originKey : copilotHomeKey(home),
      );
    } catch (error) {
      if (this.selectedAccountHome) throw copilotNativeFailure();
      throw error;
    }
  }

  diagnosticForAvailability(available: boolean): { diagnostic: string } | undefined {
    if (!this.selectedAccountHome) return undefined;
    return {
      diagnostic: available
        ? "Copilot CLI is available. Check the selected account and refresh its models separately."
        : `${COPILOT_ACCOUNT_DIAGNOSTICS.NATIVE_FAILURE}: Copilot CLI is unavailable. Check its installation on the host computer.`,
    };
  }

  diagnosticForError(): { diagnostic: string } | undefined {
    if (!this.selectedAccountHome) return undefined;
    return { diagnostic: copilotNativeFailure().message };
  }
}
