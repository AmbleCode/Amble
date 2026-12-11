import { BWS_UNAVAILABLE, type BwsConnection, type SecretsManager } from "./bws.js";
import { buildApiCall, sendApiCall, type ApiCall, type ApiMethod } from "./request.js";
import { ApiKeyDefinitionSchema, type ApiKeyDefinition, type ApiKeyStore } from "./store.js";

export class ApiKeyError extends Error {
  readonly code = "API_KEY_INVALID";
}

export type ApprovalAnswer = "approved" | "declined" | "expired" | "cancelled";

export type ApiKeyCallResult =
  | { status: "sent"; httpStatus: number; reply?: string; truncated?: boolean }
  | { status: "declined" | "expired" | "cancelled" }
  | { status: "failed"; reason: string };

export interface ApiKeysOptions {
  store: ApiKeyStore;
  secrets: SecretsManager;
  /** Asks the owner about one call. Anything but "approved" sends nothing. */
  approve(request: { agentId: string; key: string; call: ApiCall }): Promise<ApprovalAnswer>;
  fetch?: typeof fetch;
}

/**
 * API keys agents may use but never see (ADR-0425). The owner defines each key and the one
 * origin it may be sent to; every call is approved; see README.md.
 */
export class ApiKeys {
  private writes: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: ApiKeysOptions) {}

  /** Settings view. Never carries the token or a key value. */
  async status(): Promise<{ connected: boolean; serverUrl?: string; keys: ApiKeyDefinition[] }> {
    const state = await this.options.store.read();
    return {
      connected: Boolean(state.token),
      ...(state.serverUrl ? { serverUrl: state.serverUrl } : {}),
      keys: state.keys,
    };
  }

  /** Saves the token only after it has listed secrets. An empty token disconnects. */
  async connect(token: string, serverUrl?: string): Promise<void> {
    const trimmed = token.trim();
    if (trimmed) await this.options.secrets.list({ token: trimmed, serverUrl });
    await this.update((state) => ({
      version: 1,
      keys: state.keys,
      ...(trimmed ? { token: trimmed, ...(serverUrl ? { serverUrl } : {}) } : {}),
    }));
  }

  /** Ids and names for the owner's picker. */
  async listSecrets(): Promise<Array<{ id: string; name: string }>> {
    return this.options.secrets.list(await this.connection());
  }

  async save(definition: unknown): Promise<void> {
    const parsed = ApiKeyDefinitionSchema.safeParse(definition);
    if (!parsed.success) {
      throw new ApiKeyError(
        "Check the name (letters, digits, - and _), the https origin (no path) and the header.",
      );
    }
    await this.update((state) => ({
      ...state,
      keys: [...state.keys.filter((key) => key.name !== parsed.data.name), parsed.data],
    }));
  }

  async remove(name: string): Promise<void> {
    await this.update((state) => ({
      ...state,
      keys: state.keys.filter((key) => key.name !== name),
    }));
  }

  /** What an agent may know about the keys. */
  async available(): Promise<Array<{ name: string; origin: string; repliesReadable: boolean }>> {
    const { connected, keys } = await this.status();
    if (!connected) return [];
    return keys.map((key) => ({
      name: key.name,
      origin: key.origin,
      repliesReadable: key.readable,
    }));
  }

  async call(input: {
    agentId: string;
    key: string;
    method: ApiMethod;
    path: string;
    body?: unknown;
  }): Promise<ApiKeyCallResult> {
    const definition = await this.definition(input.key);
    if (!definition) return { status: "failed", reason: "There is no key with that name." };
    const call = buildApiCall(definition.origin, input);
    if ("error" in call) return { status: "failed", reason: call.error };
    const answer = await this.options.approve({
      agentId: input.agentId,
      key: definition.name,
      call,
    });
    if (answer !== "approved") return { status: answer };
    // The owner may have edited, removed or disconnected the key while deciding.
    const current = await this.definition(input.key);
    if (!current || JSON.stringify(current) !== JSON.stringify(definition)) {
      return { status: "failed", reason: "The key changed while waiting for approval." };
    }
    let secret: string;
    try {
      secret = await this.options.secrets.read(await this.connection(), current.secretId);
    } catch {
      return { status: "failed", reason: BWS_UNAVAILABLE };
    }
    if (!/^[\x21-\x7e]+$/.test(secret)) {
      return { status: "failed", reason: "That secret is not a single-line API key." };
    }
    try {
      const sent = await sendApiCall({
        call,
        auth: current.auth,
        secret,
        readable: current.readable,
        fetch: this.options.fetch ?? fetch,
      });
      const { status, ...rest } = sent;
      return { status: "sent", httpStatus: status, ...rest };
    } catch {
      // A fetch error can quote the request headers, so its message is dropped.
      return {
        status: "failed",
        reason: "The request did not complete. Redirects are refused. It may have been received.",
      };
    }
  }

  private async definition(name: string): Promise<ApiKeyDefinition | undefined> {
    const state = await this.options.store.read();
    return state.token ? state.keys.find((key) => key.name === name) : undefined;
  }

  private async connection(): Promise<BwsConnection> {
    const state = await this.options.store.read();
    if (!state.token) throw new ApiKeyError("Connect Bitwarden Secrets Manager first.");
    return { token: state.token, ...(state.serverUrl ? { serverUrl: state.serverUrl } : {}) };
  }

  /** One writer at a time, so two saves cannot drop each other. */
  private update(
    change: (
      state: Awaited<ReturnType<ApiKeyStore["read"]>>,
    ) => Awaited<ReturnType<ApiKeyStore["read"]>>,
  ): Promise<void> {
    const next = this.writes.then(async () =>
      this.options.store.write(change(await this.options.store.read())),
    );
    this.writes = next.catch(() => undefined);
    return next;
  }
}
