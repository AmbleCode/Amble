import { setTimeout as delay } from "node:timers/promises";
import type { NativeAccountSetup, NativeAccountSetupStatus } from "../native-account.js";
import {
  openCodeAccountServices,
  openCodeDeviceChallenge,
  OPENCODE_ACCOUNT_AUTH_UNVERIFIED,
} from "./opencode.js";

export interface OpenCodeV2OAuthTransport {
  get(
    input: { integrationID: string; location: { directory: string } },
    options?: { signal?: AbortSignal },
  ): Promise<{
    data: {
      methods: Array<{ id?: string; type: string; label?: string; form?: readonly unknown[] }>;
    };
  }>;
  oauth: {
    connect(
      input: { integrationID: string; methodID: string; location: { directory: string } },
      options?: { signal?: AbortSignal },
    ): Promise<{ data: { attemptID: string; url: string; mode: string; instructions?: string } }>;
    status(
      input: { integrationID: string; attemptID: string; location: { directory: string } },
      options?: { signal?: AbortSignal },
    ): Promise<{ data: { status: string } }>;
    cancel(
      input: { integrationID: string; attemptID: string; location: { directory: string } },
      options?: { signal?: AbortSignal },
    ): Promise<void>;
  };
}
interface Dependencies {
  connect(
    signal: AbortSignal,
  ): Promise<{ client: { integration?: OpenCodeV2OAuthTransport }; release(): Promise<void> }>;
  service?: string;
  cwd: string;
  openUrl?: (url: string) => Promise<void> | void;
}

// Qualified against 2.1.2 a517687f plugin/provider/chatgpt.ts. Dynamic registered
// client IDs belong to OpenCode; the origin, resource, PKCE and loopback callback
// still need checking before the host opens the provider-supplied URL.
function checkedAuthorizationQuery(url: URL): boolean {
  return Boolean(
    url.searchParams.get("client_id") &&
    url.searchParams.get("resource") === "https://api.openai.com/v1" &&
    url.searchParams.get("response_type") === "code" &&
    url.searchParams.get("code_challenge_method") === "S256" &&
    url.searchParams.get("state") &&
    url.searchParams.get("nonce") &&
    url.searchParams.get("code_challenge") &&
    url.searchParams.get("scope")?.split(" ").includes("chatgpt.tokens.use.direct"),
  );
}
function checkedAuthorizationRedirect(redirect: URL): boolean {
  return Boolean(
    redirect.protocol === "http:" &&
    redirect.hostname === "127.0.0.1" &&
    redirect.port &&
    redirect.pathname === "/auth/callback" &&
    !redirect.username &&
    !redirect.password &&
    !redirect.search &&
    !redirect.hash,
  );
}
export function checkedOpenCodeV2AuthorizationUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    const redirect = new URL(url.searchParams.get("redirect_uri") ?? "");
    if (
      url.protocol !== "https:" ||
      url.hostname !== "auth.openai.com" ||
      url.pathname !== "/api/accounts/authorize" ||
      url.username ||
      url.password ||
      url.port ||
      value.length > 8192 ||
      !checkedAuthorizationQuery(url) ||
      !checkedAuthorizationRedirect(redirect)
    )
      return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

type SignInMethod = "browser" | "code";

/** Methods qualified against 2.1.2; each is matched by both its ID and its label. */
const oauthMethods = {
  browser: { id: "chatgpt-token-sharing", label: "Sign in with ChatGPT" },
  code: { id: "chatgpt-headless", label: "Codex device code (legacy)" },
} as const;

export class OpenCodeV2NativeOAuthSetup implements NativeAccountSetup {
  private controller = new AbortController();
  private connection?: Awaited<ReturnType<Dependencies["connect"]>>;
  private connecting?: Promise<Awaited<ReturnType<Dependencies["connect"]>>>;
  private job?: Promise<NativeAccountSetupStatus>;
  private attempt?: string;
  private authenticated = false;
  private closed = false;
  private challenge?: ReturnType<typeof openCodeDeviceChallenge>;
  private canLoginWithCode = false;
  constructor(private readonly dependencies: Dependencies) {}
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
  private async connect() {
    if (this.closed) throw new Error("PROVIDER_SETUP_CLOSED");
    this.connecting ??= this.dependencies
      .connect(this.controller.signal)
      .then(async (connection) => {
        if (this.closed) {
          await connection.release();
          throw new Error("PROVIDER_SETUP_CLOSED");
        }
        this.connection = connection;
        return connection;
      })
      .catch((error) => {
        this.connecting = undefined;
        throw error;
      });
    return this.connecting;
  }
  private async methods() {
    const { client } = await this.connect();
    const integration = await client.integration!.get(
      { integrationID: "openai", location: { directory: this.dependencies.cwd } },
      { signal: this.controller.signal },
    );
    const offered = (wanted: (typeof oauthMethods)[SignInMethod]) =>
      integration.data.methods.some(
        (method) =>
          method.type === "oauth" &&
          method.id === wanted.id &&
          method.label === wanted.label &&
          !method.form?.length,
      );
    return { browser: offered(oauthMethods.browser), code: offered(oauthMethods.code) };
  }
  async check() {
    if (this.closed || this.dependencies.service !== "openai" || !this.dependencies.openUrl)
      return this.status("unknown");
    if (this.authenticated) return this.status("authenticated");
    try {
      if (this.job) return this.status("required");
      const methods = await this.methods();
      this.canLoginWithCode = methods.browser && methods.code;
      return this.status(methods.browser ? "required" : "unknown");
    } catch {
      return this.status("unknown");
    }
  }
  login(method: SignInMethod = "browser") {
    this.job ??= this.performLogin(method)
      .catch(() => this.status("unknown"))
      .finally(() => {
        this.job = undefined;
      });
    return this.job;
  }
  private async performLogin(mode: SignInMethod) {
    if (this.closed || this.dependencies.service !== "openai" || !this.dependencies.openUrl)
      return this.status("unknown");
    if (this.authenticated) return this.status("authenticated");
    const timer = setTimeout(() => {
      void this.cancel();
    }, 180_000);
    timer.unref();
    try {
      if (!(await this.methods())[mode]) return this.status("unknown");
      const { client } = await this.connect();
      const integration = client.integration!;
      const location = { directory: this.dependencies.cwd };
      const result = await integration.oauth.connect(
        { integrationID: "openai", methodID: oauthMethods[mode].id, location },
        { signal: this.controller.signal },
      );
      this.attempt = result.data.attemptID;
      const challenge =
        mode === "code"
          ? openCodeDeviceChallenge(result.data.url, result.data.instructions ?? "")
          : undefined;
      const url =
        mode === "browser" ? checkedOpenCodeV2AuthorizationUrl(result.data.url) : undefined;
      if (!this.attempt || result.data.mode !== "auto" || !(challenge || url) || this.closed)
        return this.status("unknown");
      this.challenge = challenge;
      if (url) await this.dependencies.openUrl(url);
      while (!this.closed) {
        const status = await integration.oauth.status(
          { integrationID: "openai", attemptID: this.attempt, location },
          { signal: this.controller.signal },
        );
        if (this.closed) break;
        if (status.data.status === "complete") {
          this.authenticated = true;
          this.attempt = undefined;
          return this.status("authenticated");
        }
        if (status.data.status !== "pending") break;
        await delay(250, undefined, { signal: this.controller.signal });
      }
      return this.status("unknown");
    } finally {
      clearTimeout(timer);
      this.challenge = undefined;
      await this.release();
    }
  }
  private async release() {
    const connection = this.connection;
    const attempt = this.attempt;
    this.attempt = undefined;
    this.connection = undefined;
    this.connecting = undefined;
    try {
      if (connection && attempt)
        await connection.client
          .integration!.oauth.cancel(
            {
              integrationID: "openai",
              attemptID: attempt,
              location: { directory: this.dependencies.cwd },
            },
            { signal: AbortSignal.timeout(5_000) },
          )
          .catch(() => undefined);
    } finally {
      await connection?.release();
    }
  }
  async cancel() {
    this.closed = true;
    this.controller.abort();
    await this.release();
  }
}
