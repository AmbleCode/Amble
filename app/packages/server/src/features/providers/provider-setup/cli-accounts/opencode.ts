import type { ProviderSetupState } from "@getpaseo/protocol/provider-setup";
import { execCommand } from "../../../../utils/spawn.js";
import {
  selectedOpenCodeAccountEnv,
  openCodeCliIdentity,
} from "../../../../server/agent/providers/opencode/index.js";
import type { NativeAccountSetup, NativeAccountSetupStatus } from "../index.js";
import type { OpencodeClient } from "@opencode-ai/sdk/v2/client";

export const OPENCODE_ACCOUNT_AUTH_UNVERIFIED = "OPENCODE_ACCOUNT_AUTH_UNVERIFIED";
export const openCodeAccountServices = [{ id: "openai", label: "OpenAI (ChatGPT)" }] as const;

export interface OpenCodeNativeSetupLaunch {
  command: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  service: string;
}
export interface OpenCodeNativeSetupDependencies {
  run?: typeof execCommand;
  /** Host-owned visible terminal. Native URLs/codes/output stay on the host. */
  startLogin?: (launch: OpenCodeNativeSetupLaunch) => Promise<{ cancel(): Promise<void> }>;
}
export interface OpenCodeNativeAccountState extends ProviderSetupState {
  accountServices: Array<{ id: string; label: string }>;
  accountService?: string;
  storedOAuth: boolean;
  diagnosticCode?: string;
}

/** Only classify native credential rows, never counts, paths, or environment rows. */
export function parseOpenCodeNativeAuthList(
  stdout: string,
  service: string,
): "oauth" | "required" | "unknown" {
  const label = openCodeAccountServices.find((entry) => entry.id === service);
  if (!label || stdout.length > 16384) return "unknown";
  // The native list uses ANSI terminal styling.
  // eslint-disable-next-line no-control-regex
  const lines = stdout.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "").split(/\r?\n/);
  let credentials = false;
  let complete = false;
  let oauth = false;
  for (const line of lines) {
    if (/\bEnvironment\b/.test(line)) break;
    if (/\bCredentials\b/.test(line)) {
      credentials = true;
      continue;
    }
    if (!credentials) continue;
    if (/\b\d+ credentials\s*$/.test(line)) {
      complete = true;
      break;
    }
    if (/^\s*[│┃|]?\s*[●•]\s+(?:OpenAI|openai)\s+oauth\s*$/.test(line)) oauth = true;
  }
  if (!complete) return "unknown";
  return oauth ? "oauth" : "required";
}

/** Native list proves storage, not live auth. Root must leave eligibility unadvertised. */
export class OpenCodeNativeAccountSetup {
  private generation = 0;
  private disposed = false;
  private busy = false;
  private job?: { cancel(): Promise<void> };
  private timer?: ReturnType<typeof setTimeout>;
  constructor(private readonly dependencies: OpenCodeNativeSetupDependencies = {}) {}

  private state(supported: boolean, service: string): OpenCodeNativeAccountState {
    return {
      installed: true,
      auth: "unknown",
      login: this.job ? "running" : "idle",
      canLogin: supported && Boolean(this.dependencies.startLogin),
      storedOAuth: false,
      accountServices: [...openCodeAccountServices],
      ...(supported ? { accountService: service } : {}),
      installUrl: "https://opencode.ai/docs/#install",
      instructions:
        "Stored OpenCode credentials need a fresh native browser authorization before this account can be enabled.",
      diagnosticCode: OPENCODE_ACCOUNT_AUTH_UNVERIFIED,
    };
  }

  async cancel(): Promise<void> {
    this.generation++;
    clearTimeout(this.timer);
    this.timer = undefined;
    const job = this.job;
    this.job = undefined;
    await job?.cancel().catch(() => undefined);
  }
  async dispose(): Promise<void> {
    this.disposed = true;
    await this.cancel();
  }

  async execute(
    launch: OpenCodeNativeSetupLaunch,
    action: "check" | "login",
  ): Promise<OpenCodeNativeAccountState> {
    if (this.disposed || this.busy) throw new Error("PROVIDER_SETUP_BUSY");
    this.busy = true;
    const generation = this.generation;
    const current = () => !this.disposed && generation === this.generation;
    const supported = openCodeAccountServices.some((entry) => entry.id === launch.service);
    const state = this.state(supported, launch.service);
    try {
      if (!supported) return state;
      const env = selectedOpenCodeAccountEnv(launch.env);
      // Setup must not interpret API-key or inline-auth precedence as native OAuth.
      if (!openCodeCliIdentity(env, launch.service)) return { ...state, canLogin: false };
      let status: ReturnType<typeof parseOpenCodeNativeAuthList> = "unknown";
      try {
        const result = await (this.dependencies.run ?? execCommand)(
          launch.command,
          [...launch.args, "auth", "list"],
          { cwd: launch.cwd, baseEnv: env, timeout: 10000, maxBuffer: 16384 },
        );
        status = parseOpenCodeNativeAuthList(result.stdout, launch.service);
      } catch {
        /* Raw native stdout/stderr/paths never enter responses. */
      }
      if (!current()) throw new Error("PROVIDER_SETUP_CLOSED");
      state.storedOAuth = status === "oauth";
      state.auth = status === "required" ? "required" : "unknown";
      if (action === "login" && state.canLogin && !this.job && status === "required") {
        const job = await this.dependencies.startLogin!({
          ...launch,
          env,
          args: [
            ...launch.args,
            "auth",
            "login",
            "--provider",
            "openai",
            "--method",
            "ChatGPT Pro/Plus (browser)",
          ],
        }).catch(() => undefined);
        if (!job) return { ...state, login: "failed" };
        if (!current()) {
          await job.cancel();
          throw new Error("PROVIDER_SETUP_CLOSED");
        }
        this.job = job;
        this.timer = setTimeout(() => {
          void this.cancel();
        }, 180000);
        this.timer.unref();
        state.login = "running";
        state.instructions =
          "Complete the OpenCode login in the terminal on the host computer, then check again.";
      }
      if (state.storedOAuth && this.job) {
        await this.cancel();
        state.login = "idle";
      }
      return state;
    } finally {
      this.busy = false;
    }
  }
}

export interface OpenCodeOAuthSetupDependencies {
  connect(
    signal: AbortSignal,
  ): Promise<{ client: Pick<OpencodeClient, "provider">; release(): Promise<void> }>;
  service?: string;
  cwd: string;
  openUrl?: (url: string) => Promise<void> | void;
}

function checkedOpenCodeAuthorizationUrl(value: string): string | undefined {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.hostname !== "auth.openai.com" ||
    url.pathname !== "/oauth/authorize" ||
    url.username ||
    url.password ||
    url.port ||
    url.toString().length > 8192 ||
    url.searchParams.get("client_id") !== "app_EMoamEEZ73f0CkXaXp7hrann" ||
    url.searchParams.get("redirect_uri") !== "http://localhost:1455/auth/callback"
  )
    return undefined;
  return url.toString();
}

export function openCodeDeviceChallenge(url: string, instructions: string) {
  if (url !== "https://auth.openai.com/codex/device") return undefined;
  const userCode = /^Enter code: ([A-Z0-9]{4}-[A-Z0-9]{4,5})$/.exec(instructions)?.[1];
  return userCode ? { verificationUrl: url, userCode } : undefined;
}

/** Where to send the person for the method they chose, or nothing if OpenCode's answer is unexpected. */
function openCodeSignInTarget(
  mode: "browser" | "code" | undefined,
  { url, instructions }: { url: string; instructions: string },
) {
  if (mode === "code") {
    const challenge = openCodeDeviceChallenge(url, instructions);
    return challenge ? { challenge, browserUrl: undefined } : undefined;
  }
  const browserUrl = checkedOpenCodeAuthorizationUrl(url);
  return browserUrl ? { browserUrl, challenge: undefined } : undefined;
}

/** Authentication proof is the native callback's successful write, never auth.json or a catalog. */
export class OpenCodeNativeOAuthSetup implements NativeAccountSetup {
  private generation = 0;
  private controller = new AbortController();
  private connection?: Awaited<ReturnType<OpenCodeOAuthSetupDependencies["connect"]>>;
  private connecting?: Promise<Awaited<ReturnType<OpenCodeOAuthSetupDependencies["connect"]>>>;
  private loginJob?: Promise<NativeAccountSetupStatus>;
  private authenticated = false;
  private challenge?: ReturnType<typeof openCodeDeviceChallenge>;
  private canLoginWithCode = false;
  private closed = false;
  constructor(private readonly dependencies: OpenCodeOAuthSetupDependencies) {}
  private async connect() {
    if (this.closed) throw new Error("PROVIDER_SETUP_CLOSED");
    if (this.connection) return this.connection;
    if (!this.connecting) {
      const generation = this.generation;
      this.connecting = this.dependencies
        .connect(this.controller.signal)
        .then(async (connection) => {
          if (this.closed || generation !== this.generation) {
            await connection.release();
            throw new Error("PROVIDER_SETUP_CLOSED");
          }
          this.connection = connection;
          return connection;
        })
        .catch((error) => {
          if (generation === this.generation) this.connecting = undefined;
          throw error;
        });
    }
    return this.connecting;
  }
  private status(auth: NativeAccountSetupStatus["auth"]): NativeAccountSetupStatus {
    return {
      auth,
      ...(auth === "required" && this.canLoginWithCode ? { canLoginWithCode: true } : {}),
      ...(auth === "required" ? this.challenge : {}),
      accountServices: [...openCodeAccountServices],
      ...(this.dependencies.service === "openai" ? { accountService: "openai" } : {}),
      ...(auth === "unknown" ? { diagnosticCode: OPENCODE_ACCOUNT_AUTH_UNVERIFIED } : {}),
    };
  }
  private async methods(): Promise<{ browser: number; code?: number } | undefined> {
    const { client } = await this.connect();
    const result = await client.provider.auth(
      { directory: this.dependencies.cwd },
      { signal: this.controller.signal },
    );
    if (result.error || !result.data) return undefined;
    const options = result.data.openai ?? [];
    const available = (label: string) =>
      options.findIndex(
        (method) => method.type === "oauth" && method.label === label && !method.prompts?.length,
      );
    const browser = available("ChatGPT Pro/Plus (browser)");
    if (browser < 0) return undefined;
    const code = available("ChatGPT Pro/Plus (headless)");
    return code < 0 ? { browser } : { browser, code };
  }
  async check(): Promise<NativeAccountSetupStatus> {
    if (!this.dependencies.service) return this.status("unknown");
    if (this.closed || this.dependencies.service !== "openai" || !this.dependencies.openUrl)
      return this.status("unknown");
    if (this.authenticated) return this.status("authenticated");
    try {
      if (this.loginJob) return this.status("required");
      const methods = await this.methods();
      this.canLoginWithCode = methods?.code !== undefined;
      return this.status(methods ? "required" : "unknown");
    } catch {
      return this.status("unknown");
    }
  }
  login(method?: "browser" | "code"): Promise<NativeAccountSetupStatus> {
    if (this.loginJob) return this.loginJob;
    const job = this.performLogin(method).catch(() => this.status("unknown"));
    this.loginJob = job;
    void job.then(() => {
      if (this.loginJob === job) this.loginJob = undefined;
      return undefined;
    });
    return job;
  }
  /** Ask OpenCode to start the chosen method; nothing if its answer is unexpected. */
  private async authorize(mode?: "browser" | "code") {
    const methods = await this.methods();
    const method = mode === "code" ? methods?.code : methods?.browser;
    if (method === undefined) return undefined;
    const { client } = await this.connect();
    const parameters = { providerID: "openai", directory: this.dependencies.cwd, method };
    const authorization = await client.provider.oauth.authorize(parameters, {
      signal: this.controller.signal,
    });
    if (authorization.error || authorization.data?.method !== "auto") return undefined;
    const target = openCodeSignInTarget(mode, authorization.data);
    return target ? { client, parameters, target } : undefined;
  }
  private async performLogin(mode?: "browser" | "code"): Promise<NativeAccountSetupStatus> {
    if (this.closed || this.dependencies.service !== "openai" || !this.dependencies.openUrl)
      return this.status("unknown");
    if (this.authenticated) return this.status("authenticated");
    const generation = this.generation;
    const timer = setTimeout(() => {
      void this.cancel();
    }, 180000);
    timer.unref();
    try {
      const started = await this.authorize(mode);
      if (!started) return this.status("unknown");
      const { client, parameters, target } = started;
      if (this.closed || generation !== this.generation) return this.status("unknown");
      // Attach rejection handling immediately; browser opening can itself fail.
      const callback = client.provider.oauth
        .callback(parameters, { signal: this.controller.signal })
        .then((result) => !result.error && result.data === true && result.response.status === 200)
        .catch(() => false);
      this.challenge = target.challenge;
      if (target.browserUrl) await this.dependencies.openUrl(target.browserUrl);
      const success = await callback;
      if (success && !this.closed && generation === this.generation) this.authenticated = true;
      return this.status(this.authenticated ? "authenticated" : "unknown");
    } finally {
      clearTimeout(timer);
      this.challenge = undefined;
      if (!this.authenticated && !this.closed) {
        this.generation++;
        this.controller.abort();
        this.controller = new AbortController();
        const connection = this.connection;
        this.connection = undefined;
        this.connecting = undefined;
        await connection?.release().catch(() => undefined);
      }
    }
  }
  async cancel(): Promise<void> {
    this.closed = true;
    this.generation++;
    this.controller.abort();
    const connection = this.connection;
    this.connection = undefined;
    await connection?.release().catch(() => undefined);
  }
}
