import type { ChildProcess } from "node:child_process";
import { homedir } from "node:os";
import type { ProviderSetupState } from "@getpaseo/protocol/provider-setup";
import type { DirectKeySource } from "@getpaseo/protocol/direct-key-sources";
import type { NativeAccountSetup, NativeAccountSetupInput } from "./native-account.js";
import { openNativeLoginUrl } from "./open-url.js";
import { NativeAccountController } from "./native-controller.js";
import { cloudPreinstalledProviders, startProviderDefaults } from "./initial-defaults.js";
import { isHostedCloudComputer, withoutHostedLogin } from "./hosted-login-policy.js";
export type {
  NativeAccountSetup,
  NativeAccountSetupStatus,
  NativeAccountSetupInput,
} from "./native-account.js";
export {
  OpenCodeNativeOAuthSetup,
  openCodeAccountServices,
  OPENCODE_ACCOUNT_AUTH_UNVERIFIED,
} from "./cli-accounts/opencode.js";
export { createCopilotNativeAccountSetup } from "./cli-accounts/copilot.js";
export { checkProviderInstallation } from "./installation.js";
export { OpenCodeV2NativeOAuthSetup } from "./cli-accounts/opencode-v2.js";
export { createOmpCliAccountSetup } from "./cli-accounts/omp.js";
import { execCommand, spawnProcess } from "../../../utils/spawn.js";
import { findDefaultCodexBinary } from "../../../server/agent/providers/codex/launch.js";
import { terminateWithTreeKill } from "../../../utils/tree-kill.js";
import {
  checkNativeProviderKey,
  checkDirectProviderKey,
} from "../../../integrations/provider-keys/index.js";
import {
  checkProviderLaunchAvailable,
  createProviderEnvSpec,
  resolveProviderLaunch,
  type ProviderRuntimeSettings,
} from "../../../server/agent/provider-launch-config.js";

interface Definition {
  base: string;
  settings?: ProviderRuntimeSettings;
  installed: boolean;
  keySource?: DirectKeySource;
  accountService?: string;
  nativeLoginHome?: string;
  createNativeAccountSetup?: (input: NativeAccountSetupInput) => NativeAccountSetup | undefined;
}

/** Background discovery is owned by the daemon and never starts a sign-in flow. */
export function startInitialProviderChecks(
  options: Pick<
    Parameters<typeof startProviderDefaults>[0],
    "read" | "save" | "applyProviders" | "subscribe" | "onError"
  > & {
    resolve: (provider: string) => Promise<Definition>;
  },
) {
  const setup = new ProviderSetup(options.resolve);
  return startProviderDefaults({
    preinstalled: cloudPreinstalledProviders(process.env),
    ...options,
    check: (provider) => setup.execute(provider, "check"),
    disposeSetup: () => setup.dispose(),
  });
}
const guides: Record<string, string> = {
  claude: "https://code.claude.com/docs/en/setup",
  codex: "https://developers.openai.com/codex/cli",
  opencode: "https://opencode.ai/docs/#install",
  copilot: "https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli",
  pi: "https://github.com/badlogic/pi-mono/tree/main/packages/coding-agent",
  omp: "https://github.com/can1357/oh-my-pi",
};
const authArgs: Record<string, string[]> = {
  claude: ["auth", "status"],
  codex: ["login", "status"],
};
const loginArgs: Record<string, string[]> = { claude: ["auth", "login"], codex: ["login"] };
const keyVars: Record<string, string> = { claude: "ANTHROPIC_API_KEY", codex: "OPENAI_API_KEY" };

interface LoginJob {
  child: ChildProcess;
  timer: ReturnType<typeof setTimeout>;
  failed: boolean;
  done: boolean;
}

/** Checks and browser login are independent per provider; the session owns their disposal. */
export class ProviderSetup {
  private readonly jobs = new Map<string, LoginJob>();
  private readonly nativeAccounts = new NativeAccountController();
  private readonly busy = new Set<string>();
  private disposed = false;
  private readonly generations = new Map<string, number>();
  constructor(
    private readonly resolve: (provider: string) => Promise<Definition>,
    private readonly run = execCommand,
    private readonly spawn = spawnProcess,
    private readonly checkKey = checkNativeProviderKey,
    private readonly checkSourceKey = checkDirectProviderKey,
    private readonly openUrl = openNativeLoginUrl,
    private readonly onNativeLoginAuthenticated: (provider: string) => void = () => {},
    private readonly hostedLoginBlocked: () => boolean = isHostedCloudComputer,
  ) {}

  dispose(): void {
    this.disposed = true;
    this.nativeAccounts.dispose();
    for (const provider of this.jobs.keys()) this.cancel(provider);
  }
  private cancel(provider: string): void {
    this.nativeAccounts.cancel(provider);
    const job = this.jobs.get(provider);
    this.jobs.delete(provider);
    if (job) {
      clearTimeout(job.timer);
      if (!job.done)
        void terminateWithTreeKill(job.child, { gracefulTimeoutMs: 500, forceTimeoutMs: 500 });
    }
  }
  private startLogin(
    provider: string,
    command: string,
    args: string[],
    options: Parameters<typeof spawnProcess>[2],
  ): void {
    this.cancel(provider);
    const child = this.spawn(command, args, {
      ...options,
      stdio: "ignore",
    });
    const job = {
      child,
      failed: false,
      done: false,
      timer: setTimeout(() => {
        job.failed = true;
        void terminateWithTreeKill(child, { gracefulTimeoutMs: 500, forceTimeoutMs: 500 });
      }, 180000),
    };
    job.timer.unref();
    const finish = (failed: boolean) => {
      job.done = true;
      job.failed ||= failed;
      clearTimeout(job.timer);
    };
    child.once("error", () => finish(true));
    child.once("exit", (code) => finish(code !== 0));
    this.jobs.set(provider, job);
  }
  private async checkAuth(
    base: string,
    command: string,
    args: string[],
    options: Parameters<typeof execCommand>[2],
    nativeLoginHome?: string,
  ): Promise<ProviderSetupState["auth"]> {
    try {
      const result = await this.run(command, args, {
        ...options,
        timeout: 10000,
        maxBuffer: 16384,
      });
      let auth: ProviderSetupState["auth"] = "authenticated";
      if (base === "claude") {
        const status = JSON.parse(result.stdout);
        auth = status.loggedIn === true ? "authenticated" : "required";
        if (
          nativeLoginHome &&
          (status.authMethod !== "claude.ai" ||
            status.apiProvider !== "firstParty" ||
            (status.configDirectory !== undefined && status.configDirectory !== nativeLoginHome))
        )
          auth = "required";
      }
      if (
        base === "codex" &&
        nativeLoginHome &&
        !/Logged in using ChatGPT/i.test(`${result.stdout} ${result.stderr}`)
      )
        auth = "required";
      return auth;
    } catch (error) {
      // Only a normal unauthenticated exit is a sign-in requirement. Timeouts,
      // unsupported CLI versions and malformed output are not successful probes.
      return (error as { code?: unknown }).code === 1 ? "required" : "unknown";
    }
  }
  private requireCurrentGeneration(provider: string, generation: number): void {
    if (this.disposed || generation !== (this.generations.get(provider) ?? 0))
      throw new Error("PROVIDER_SETUP_CLOSED");
  }
  private async checkSavedKey(source: DirectKeySource, env: Record<string, string>) {
    if (source.agent === "claude" || source.agent === "codex")
      return this.checkKey(source.agent, env);
    return this.checkSourceKey(source, env);
  }
  private async executeCheck(
    provider: string,
    action: "check" | "login",
    generation: number,
  ): Promise<ProviderSetupState> {
    const definition = await this.resolve(provider);
    this.requireCurrentGeneration(provider, generation);
    const { base, settings, installed } = definition;
    const state: ProviderSetupState = {
      installed,
      auth: "unknown",
      login: "idle",
      canLogin: false,
      installUrl: guides[base],
      instructions: installed
        ? "Complete this provider's authentication on the host computer, then check again. Custom providers may use an API key instead of browser sign-in."
        : "Install the provider CLI on the host computer, then check again.",
    };
    if (!installed) return state;
    if (definition.keySource && definition.keySource.agent === base) {
      const checked = await this.checkSavedKey(definition.keySource, settings?.env ?? {});
      this.requireCurrentGeneration(provider, generation);
      return { ...state, ...checked };
    }
    const keyEnv = keyVars[base];
    if (keyEnv && settings?.env?.[keyEnv]?.trim()) {
      const checked = await this.checkKey(base as "claude" | "codex", settings.env);
      this.requireCurrentGeneration(provider, generation);
      return { ...state, ...checked, canLogin: false };
    }
    if (definition.createNativeAccountSetup) {
      const native = await this.checkNativeSetup(provider, action, generation, state, definition);
      if (native) return native;
    }
    if (!authArgs[base]) return state;
    const launch = await resolveProviderLaunch({
      defaultBinary:
        base === "codex" ? { command: "codex", resolvePath: findDefaultCodexBinary } : base,
      commandConfig: settings?.command,
    });
    const availability = await checkProviderLaunchAvailable(launch);
    this.requireCurrentGeneration(provider, generation);
    if (!availability.available) return state;
    const command = availability.resolvedPath ?? launch.command;
    const options = { ...createProviderEnvSpec({ runtimeSettings: settings }), cwd: homedir() };
    state.canLogin = true;
    return this.checkNativeAccount(
      provider,
      base,
      action,
      generation,
      state,
      command,
      launch.args,
      options,
      definition.nativeLoginHome,
    );
  }
  private async checkNativeSetup(
    provider: string,
    action: "check" | "login",
    generation: number,
    state: ProviderSetupState,
    definition: Definition,
  ): Promise<ProviderSetupState | undefined> {
    return this.nativeAccounts.check({
      provider,
      action,
      state,
      create: () =>
        definition.createNativeAccountSetup?.({
          service: definition.accountService,
          openUrl: this.openUrl,
        }),
      requireCurrent: () => this.requireCurrentGeneration(provider, generation),
      onAuthenticated: () => this.onNativeLoginAuthenticated(provider),
    });
  }
  private async checkNativeAccount(
    provider: string,
    base: string,
    action: "check" | "login",
    generation: number,
    state: ProviderSetupState,
    command: string,
    args: string[],
    options: Parameters<typeof execCommand>[2],
    nativeLoginHome?: string,
  ): Promise<ProviderSetupState> {
    const job = this.jobs.get(provider);
    // Credentials can become available before the interactive CLI exits. Probe
    // them during polling so a lingering login process cannot hide a ready account.
    state.auth = await this.checkAuth(
      base,
      command,
      [...args, ...authArgs[base]!],
      options,
      nativeLoginHome,
    );
    this.requireCurrentGeneration(provider, generation);
    if (state.auth === "authenticated") this.cancel(provider);
    else if (job && !job.done) state.login = "running";
    else if (job?.failed) state.login = "failed";
    if (action === "login" && state.auth === "required") {
      if (state.login !== "running")
        this.startLogin(provider, command, [...args, ...loginArgs[base]!], options);
      state.login = "running";
    }
    if (state.auth === "authenticated")
      state.instructions = "Account connected. Next, Amble will refresh this provider's models.";
    else if (state.login === "running")
      state.instructions =
        "Finish signing in in the browser on the host computer. Amble will check again automatically.";
    else
      state.instructions = "Sign in with the provider CLI on the host computer, then check again.";
    return state;
  }
  async execute(
    provider: string,
    action: "check" | "login" | "cancel",
  ): Promise<ProviderSetupState> {
    if (action === "cancel") {
      this.generations.set(provider, (this.generations.get(provider) ?? 0) + 1);
      this.cancel(provider);
      return {
        installed: false,
        auth: "unknown",
        login: "idle",
        canLogin: false,
        instructions: "Setup closed.",
      };
    }
    const generation = this.generations.get(provider) ?? 0;
    if (this.disposed || this.busy.has(provider)) throw new Error("PROVIDER_SETUP_BUSY");
    this.busy.add(provider);
    try {
      if (!this.hostedLoginBlocked()) return await this.executeCheck(provider, action, generation);
      // A login request on a hosted computer degrades to a status check; no CLI starts.
      return withoutHostedLogin(await this.executeCheck(provider, "check", generation));
    } finally {
      this.busy.delete(provider);
    }
  }
}
