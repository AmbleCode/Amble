import {
  ManagedVoiceLeaseSchema,
  ManagedVoiceUsageSchema,
  isManagedVoiceUsageCurrent,
  type ManagedVoiceLease,
  type ManagedVoiceUsage,
} from "@getpaseo/protocol/managed-voice";
import {
  ManagedVoiceDailySchema,
  type ManagedVoiceDaily,
} from "@getpaseo/protocol/managed-voice-daily";
import { getEitherHeader } from "../../utils/lyre-wire-headers.js";

const HEADER_INT = /^(0|[1-9][0-9]{0,7})$/;

/**
 * The finite daily allowance arrives in headers, never the strict v1 JSON, so an older
 * daemon keeps parsing the usage object. A malformed or absent header yields null and
 * the caller falls back to the v1 allowance.
 */
function parseManagedVoiceDaily(headers: Headers): ManagedVoiceDaily | null {
  const limit = getEitherHeader(headers, "X-Amble-Voice-Daily-Limit-Ms");
  const remaining = getEitherHeader(headers, "X-Amble-Voice-Daily-Remaining-Ms");
  const parsed = ManagedVoiceDailySchema.safeParse({
    version: 1,
    tier: getEitherHeader(headers, "X-Amble-Voice-Tier"),
    limitMs: limit && HEADER_INT.test(limit) ? Number(limit) : Number.NaN,
    remainingMs: remaining && HEADER_INT.test(remaining) ? Number(remaining) : Number.NaN,
    resetAt: getEitherHeader(headers, "X-Amble-Voice-Reset-At"),
    expiresAt: getEitherHeader(headers, "X-Amble-Voice-Expires-At"),
    allowed: remaining !== null && HEADER_INT.test(remaining) && Number(remaining) > 0,
  });
  return parsed.success ? parsed.data : null;
}

const codes = new Set([
  "VOICE_AUTH_REQUIRED",
  "VOICE_HOST_REQUIRED",
  "VOICE_SETUP_REQUIRED",
  "VOICE_REQUEST_INVALID",
  "VOICE_AUDIO_INVALID",
  "VOICE_QUOTA_EXHAUSTED",
  "VOICE_VERIFICATION_REQUIRED",
  "VOICE_BUSY",
  "VOICE_REQUEST_REPLAYED",
  "VOICE_UNAVAILABLE",
  "VOICE_CANCELLED",
]);
export function createManagedVoiceServiceClient(
  config: {
    projectUrl: string;
    publishableKey?: string;
  },
  fetcher: typeof fetch = fetch,
) {
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(config.projectUrl))
    throw new Error("VOICE_SETUP_REQUIRED");
  const publishableKey = config.publishableKey?.trim() ?? "";
  /** Account-authenticated lease routes need the public key; lease-token routes do not. */
  function requirePublishableKey(): string {
    if (!/^sb_publishable_[A-Za-z0-9_-]{16,512}$/.test(publishableKey))
      throw new Error("VOICE_SETUP_REQUIRED");
    return publishableKey;
  }
  async function request(
    route: "status" | "audio/transcriptions",
    token: string,
    body: FormData | string,
    lifetime: AbortSignal,
  ) {
    if (!/^lv1_[a-f0-9]{64}$/.test(token)) throw new Error("VOICE_AUTH_REQUIRED");
    const controller = new AbortController();
    const abort = () => controller.abort();
    lifetime.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(abort, route === "status" ? 10_000 : 45_000);
    timer.unref?.();
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let rejectAbort!: (error: Error) => void;
    const stopped = new Promise<never>((_, reject) => {
      rejectAbort = reject;
    });
    const cancelled = () => {
      void reader?.cancel().catch(() => {});
      rejectAbort(new Error("VOICE_CANCELLED"));
    };
    controller.signal.addEventListener("abort", cancelled, { once: true });
    const url = `${config.projectUrl}/functions/v1/amble-voice/${route}`;
    const work = async () => {
      const response = await fetcher(url, {
        method: "POST",
        redirect: "error",
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(typeof body === "string" ? { "Content-Type": "application/json" } : {}),
        },
        body,
      });
      reader = response.body?.getReader();
      if (
        controller.signal.aborted ||
        !reader ||
        response.redirected ||
        (response.url && response.url !== url) ||
        !/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "")
      )
        throw new Error("VOICE_UNAVAILABLE");
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const { value, done } = await reader.read();
        if (controller.signal.aborted) throw new Error("VOICE_CANCELLED");
        if (done) break;
        size += value.byteLength;
        if (size > 65536) throw new Error("VOICE_UNAVAILABLE");
        chunks.push(value);
      }
      const raw: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (!response.ok) {
        const code = raw && typeof raw === "object" && "code" in raw ? raw.code : null;
        throw new Error(typeof code === "string" && codes.has(code) ? code : "VOICE_UNAVAILABLE");
      }
      return { raw, headers: response.headers };
    };
    try {
      if (lifetime.aborted) throw new Error("VOICE_CANCELLED");
      return await Promise.race([work(), stopped]);
    } catch (error) {
      // Do not retain provider errors or credential-bearing request causes.
      // eslint-disable-next-line preserve-caught-error
      throw new Error(
        error instanceof Error && codes.has(error.message) ? error.message : "VOICE_UNAVAILABLE",
      );
    } finally {
      clearTimeout(timer);
      lifetime.removeEventListener("abort", abort);
      controller.signal.removeEventListener("abort", cancelled);
      controller.abort();
      void reader?.cancel().catch(() => {});
    }
  }
  /**
   * Account-authenticated lease routes. A headless host mints its own voice lease with
   * the account bearer it already holds; the service verifies the account, host and paid
   * term and returns a free or pro lease. The bearer never leaves this process.
   */
  async function accountRequest(
    route: "lease" | "revoke",
    body: Record<string, unknown>,
    token: string,
    lifetime: AbortSignal,
  ): Promise<unknown> {
    if (!/^[A-Za-z0-9._-]{20,8192}$/.test(token) || token.startsWith("lv1_"))
      throw new Error("VOICE_AUTH_REQUIRED");
    const apikey = requirePublishableKey();
    const controller = new AbortController();
    const abort = () => controller.abort();
    lifetime.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(abort, 15_000);
    timer.unref?.();
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let rejectAbort!: (error: Error) => void;
    const stopped = new Promise<never>((_, reject) => {
      rejectAbort = reject;
    });
    const cancelled = () => {
      void reader?.cancel().catch(() => {});
      rejectAbort(new Error("VOICE_CANCELLED"));
    };
    controller.signal.addEventListener("abort", cancelled, { once: true });
    const url = `${config.projectUrl}/functions/v1/amble-voice/${route}`;
    const work = async () => {
      const response = await fetcher(url, {
        method: "POST",
        redirect: "error",
        signal: controller.signal,
        headers: {
          apikey,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      reader = response.body?.getReader();
      if (
        controller.signal.aborted ||
        !reader ||
        response.redirected ||
        (response.url && response.url !== url) ||
        !/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "")
      )
        throw new Error("VOICE_UNAVAILABLE");
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const { value, done } = await reader.read();
        if (controller.signal.aborted) throw new Error("VOICE_CANCELLED");
        if (done) break;
        size += value.byteLength;
        if (size > 8192) throw new Error("VOICE_UNAVAILABLE");
        chunks.push(value);
      }
      const raw: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (!response.ok) {
        const code = raw && typeof raw === "object" && "code" in raw ? raw.code : null;
        throw new Error(typeof code === "string" && codes.has(code) ? code : "VOICE_UNAVAILABLE");
      }
      return raw;
    };
    try {
      if (lifetime.aborted) throw new Error("VOICE_CANCELLED");
      return await Promise.race([work(), stopped]);
    } catch (error) {
      // Do not retain provider errors or credential-bearing request causes.
      // eslint-disable-next-line preserve-caught-error
      throw new Error(
        error instanceof Error && codes.has(error.message) ? error.message : "VOICE_UNAVAILABLE",
      );
    } finally {
      clearTimeout(timer);
      lifetime.removeEventListener("abort", abort);
      controller.signal.removeEventListener("abort", cancelled);
      controller.abort();
      void reader?.cancel().catch(() => {});
    }
  }
  return {
    async issue(
      hostId: string,
      accessToken: string,
      signal: AbortSignal,
    ): Promise<ManagedVoiceLease> {
      const lease = ManagedVoiceLeaseSchema.parse(
        await accountRequest("lease", { hostId }, accessToken, signal),
      );
      if (lease.hostId !== hostId || !isManagedVoiceUsageCurrent(lease))
        throw new Error("VOICE_UNAVAILABLE");
      return lease;
    },
    async revoke(leaseId: string, accessToken: string, signal: AbortSignal): Promise<void> {
      if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(leaseId))
        throw new Error("VOICE_REQUEST_INVALID");
      await accountRequest("revoke", { leaseId }, accessToken, signal);
    },
    async status(
      token: string,
      signal: AbortSignal,
    ): Promise<{ usage: ManagedVoiceUsage; daily: ManagedVoiceDaily | null }> {
      const { raw, headers } = await request("status", token, "{}", signal);
      const parsed = ManagedVoiceUsageSchema.safeParse(raw);
      if (!parsed.success || parsed.data.tier === "guest") throw new Error("VOICE_UNAVAILABLE");
      return { usage: parsed.data, daily: parseManagedVoiceDaily(headers) };
    },
    async transcribe(
      token: string,
      wav: Buffer,
      options: { language?: string; prompt?: string },
      signal: AbortSignal,
    ) {
      if (wav.length < 46 || wav.length > 44 + 120_000 * 48) throw new Error("VOICE_AUDIO_INVALID");
      const body = new FormData();
      body.set("file", new Blob([new Uint8Array(wav)], { type: "audio/wav" }), "voice.wav");
      body.set("model", "whisper-large-v3-turbo");
      body.set("response_format", "json");
      if (options.language && /^[a-z]{2}$/.test(options.language))
        body.set("language", options.language);
      if (options.prompt && Buffer.byteLength(options.prompt) <= 1024)
        body.set("prompt", options.prompt);
      const { raw, headers } = await request("audio/transcriptions", token, body, signal);
      const remaining = getEitherHeader(headers, "X-Amble-Voice-Remaining-Ms");
      const tier = getEitherHeader(headers, "X-Amble-Voice-Tier");
      let remainingMs: number | null | undefined;
      if (remaining === "unlimited") remainingMs = null;
      else if (remaining && /^(0|[1-9][0-9]{0,5})$/.test(remaining))
        remainingMs = Number(remaining);
      const parsed = ManagedVoiceUsageSchema.safeParse({
        tier,
        remainingMs,
        allowed: tier === "pro" || (typeof remainingMs === "number" && remainingMs > 0),
        resetAt: getEitherHeader(headers, "X-Amble-Voice-Reset-At"),
        expiresAt: getEitherHeader(headers, "X-Amble-Voice-Expires-At"),
        maxAudioMs: 120_000,
      });
      if (
        !parsed.success ||
        parsed.data.tier === "guest" ||
        !raw ||
        typeof raw !== "object" ||
        !("text" in raw) ||
        typeof raw.text !== "string" ||
        raw.text.length > 32768
      )
        throw new Error("VOICE_UNAVAILABLE");
      return { text: raw.text, usage: parsed.data, daily: parseManagedVoiceDaily(headers) };
    },
  };
}
