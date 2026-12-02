/**
 * Client for the hosted chat exchange: encrypted, expiring copies of one chat, kept by the
 * account's service so a chat on a computer that was never paired can read it. The service
 * only ever holds ciphertext (see sealed.ts). Uploading, listing and revoking need the
 * signed-in account's token, which the account boundary installs in memory; redeeming
 * needs no account, only the public project key and the code.
 */
const PROJECT_URL = /^https:\/\/[a-z0-9]{20}\.supabase\.co$/;
const TIMEOUT_MS = 15_000;
const MAX_RESPONSE_CHARS = 262_144;
const ID = /^[0-9A-HJKMNP-TV-Z]{8}$/;

export type HostedExchangeFailure =
  | "CHAT_SHARE_SIGN_IN_REQUIRED"
  | "CHAT_SHARE_LIMIT"
  | "CHAT_SHARE_UNAVAILABLE";

export class HostedExchangeError extends Error {
  constructor(readonly code: HostedExchangeFailure) {
    super(code);
    this.name = "HostedExchangeError";
  }
}

export interface HostedExchangeConfig {
  projectUrl: string;
  publishableKey: string;
}

export interface HostedExchangePorts {
  config(): HostedExchangeConfig | null;
  /** The signed-in account's current access token, or null. Never logged or returned. */
  accessToken(): string | null;
  fetcher?: typeof fetch;
}

export interface HostedShareRecord {
  id: string;
  createdAt: number;
  expiresAt: number;
  reads: number;
  maxReads: number;
}

const time = (value: unknown): number => {
  const parsed = typeof value === "string" ? Date.parse(value) : Number.NaN;
  if (!Number.isFinite(parsed)) throw new HostedExchangeError("CHAT_SHARE_UNAVAILABLE");
  return parsed;
};

export function createHostedChatExchange(ports: HostedExchangePorts) {
  const fetcher = ports.fetcher ?? fetch;

  function target() {
    const config = ports.config();
    if (!config || !PROJECT_URL.test(config.projectUrl) || !config.publishableKey)
      throw new HostedExchangeError("CHAT_SHARE_UNAVAILABLE");
    return config;
  }

  async function send(
    path: "" | "/resolve",
    bearer: string,
    body: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<Record<string, unknown>> {
    const config = target();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const active = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    try {
      const response = await fetcher(
        `${config.projectUrl}/functions/v1/amble-chat-exchange${path}`,
        {
          method: "POST",
          redirect: "error",
          signal: active,
          headers: {
            "Content-Type": "application/json",
            apikey: config.publishableKey,
            Authorization: `Bearer ${bearer}`,
          },
          body: JSON.stringify(body),
        },
      );
      const text = await response.text();
      if (text.length > MAX_RESPONSE_CHARS) throw new HostedExchangeError("CHAT_SHARE_UNAVAILABLE");
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
      const result =
        parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
      if (!response.ok) {
        if (response.status === 401) throw new HostedExchangeError("CHAT_SHARE_SIGN_IN_REQUIRED");
        if (response.status === 429) throw new HostedExchangeError("CHAT_SHARE_LIMIT");
        throw new HostedExchangeError("CHAT_SHARE_UNAVAILABLE");
      }
      return result;
    } catch (error) {
      if (error instanceof HostedExchangeError) throw error;
      throw new HostedExchangeError("CHAT_SHARE_UNAVAILABLE");
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  }

  const account = () => {
    const token = ports.accessToken();
    if (!token) throw new HostedExchangeError("CHAT_SHARE_SIGN_IN_REQUIRED");
    return token;
  };

  return {
    /** The service is configured; says nothing about whether an account is signed in. */
    configured(): boolean {
      try {
        target();
        return true;
      } catch {
        return false;
      }
    },

    signedIn(): boolean {
      return ports.accessToken() !== null;
    },

    async upload(input: {
      id: string;
      verifier: string;
      sealed: string;
      expiresInSeconds: number;
    }): Promise<{ expiresAt: number; createdAt: number }> {
      const result = await send("", account(), {
        action: "create",
        id: input.id,
        verifier: input.verifier,
        ciphertext: input.sealed,
        expiresIn: input.expiresInSeconds,
      });
      if (result.id !== input.id) throw new HostedExchangeError("CHAT_SHARE_UNAVAILABLE");
      return { createdAt: time(result.createdAt), expiresAt: time(result.expiresAt) };
    },

    async list(): Promise<HostedShareRecord[]> {
      const result = await send("", account(), { action: "list" });
      const rows = Array.isArray(result.links) ? result.links : [];
      return rows.slice(0, 20).flatMap((row: unknown) => {
        const value = row as Record<string, unknown>;
        if (typeof value?.id !== "string" || !ID.test(value.id)) return [];
        return [
          {
            id: value.id,
            createdAt: time(value.createdAt),
            expiresAt: time(value.expiresAt),
            reads: Number.isInteger(value.reads) ? (value.reads as number) : 0,
            maxReads: Number.isInteger(value.maxReads) ? (value.maxReads as number) : 25,
          },
        ];
      });
    },

    async revoke(id: string): Promise<boolean> {
      if (!ID.test(id)) return false;
      const result = await send("", account(), { action: "revoke", id });
      return result.revoked === true;
    },

    /** Anonymous: the verifier is the credential, so no account is needed to read. */
    async redeem(
      input: { id: string; verifier: string },
      signal?: AbortSignal,
    ): Promise<{ sealed: string; expiresAt: number }> {
      if (!ID.test(input.id)) throw new HostedExchangeError("CHAT_SHARE_UNAVAILABLE");
      const result = await send("/resolve", input.verifier, { id: input.id }, signal);
      if (typeof result.ciphertext !== "string" || result.ciphertext.length === 0)
        throw new HostedExchangeError("CHAT_SHARE_UNAVAILABLE");
      return { sealed: result.ciphertext, expiresAt: time(result.expiresAt) };
    },
  };
}

export type HostedChatExchange = ReturnType<typeof createHostedChatExchange>;
