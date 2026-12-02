import {
  isManagedVoiceUsageCurrent,
  managedVoiceUnavailable,
  type ManagedVoiceCapability,
} from "@getpaseo/protocol/managed-voice";
import type { Logger } from "pino";
import { limitsForTier } from "../../account-billing/entitlements/tier-limits.js";
import { GuestVoiceLedger } from "./guest-ledger.js";

const FREE_VOICE = limitsForTier("free");
const MAX_AUDIO_SAMPLES = FREE_VOICE.voiceMaxAudioSeconds * 48_000;

export interface GuestVoiceInput {
  available(): boolean;
  transcribe(
    pcm24k: Buffer,
    options: { language?: string; prompt?: string },
    signal: AbortSignal,
  ): Promise<string>;
}

/** The existing STT adapter emits canonical PCM16 mono 24kHz WAV, not arbitrary media. */
function audio(wav: Buffer): Buffer {
  if (
    wav.length <= 44 ||
    wav.length > 44 + MAX_AUDIO_SAMPLES ||
    (wav.length - 44) % 2 ||
    wav.toString("ascii", 0, 4) !== "RIFF" ||
    wav.readUInt32LE(4) !== wav.length - 8 ||
    wav.toString("ascii", 8, 16) !== "WAVEfmt " ||
    wav.readUInt32LE(16) !== 16 ||
    wav.readUInt16LE(20) !== 1 ||
    wav.readUInt16LE(22) !== 1 ||
    wav.readUInt32LE(24) !== 24_000 ||
    wav.readUInt32LE(28) !== 48_000 ||
    wav.readUInt16LE(32) !== 2 ||
    wav.readUInt16LE(34) !== 16 ||
    wav.toString("ascii", 36, 40) !== "data" ||
    wav.readUInt32LE(40) !== wav.length - 44
  )
    throw new Error("VOICE_REQUEST_INVALID");
  return Buffer.from(wav.subarray(44));
}

export function createGuestVoiceRuntime(deps: {
  home: string;
  input: GuestVoiceInput;
  now?: () => number;
  logger?: Logger;
}) {
  const now = deps.now ?? Date.now;
  const logged = new Set<string>();
  const logUnavailable = (code: string) => {
    if (!deps.logger || logged.has(code)) return;
    logged.add(code);
    deps.logger.warn({ code }, "Signed-out voice unavailable; guest input stays disabled");
  };
  let ledger: GuestVoiceLedger | null = null;
  try {
    ledger = new GuestVoiceLedger(deps.home);
  } catch {
    // Voice failure must not block local development; record the typed reason so a
    // host whose guest ledger cannot open is diagnosable instead of silently mute.
    logUnavailable("VOICE_LEDGER_UNAVAILABLE");
  }
  let capability: ManagedVoiceCapability = managedVoiceUnavailable("VOICE_UNAVAILABLE");
  let job: AbortController | null = null;
  let generation = 0;
  let closed = false;
  let tokens = 20;
  let refilledAt = performance.now();
  let publication: ReturnType<typeof setTimeout> | null = null;
  let primed = false;
  const listeners = new Set<() => void>();
  function refresh() {
    if (closed || job) return;
    // The first refresh runs before the speech runtime has reconciled, so its
    // "local input not ready" is expected startup state, not a fault.
    const initial = !primed;
    primed = true;
    let failure: string | null = null;
    try {
      if (!ledger) {
        failure = "VOICE_LEDGER_UNAVAILABLE";
        throw new Error(failure);
      }
      if (!deps.input.available()) {
        failure = "VOICE_LOCAL_INPUT_UNAVAILABLE";
        throw new Error(failure);
      }
      const usage = ledger.read(now());
      capability = {
        version: 1,
        code: usage.remainingMs > 0 ? "ready" : "VOICE_QUOTA_EXHAUSTED",
        usage: {
          ...usage,
          tier: "guest",
          allowed: usage.remainingMs > 0,
          maxAudioMs: 120_000,
          expiresAt: new Date(Math.min(now() + 90_000, Date.parse(usage.resetAt))).toISOString(),
        },
      };
    } catch {
      if (!initial) logUnavailable(failure ?? "VOICE_LEDGER_UNAVAILABLE");
      capability = managedVoiceUnavailable("VOICE_UNAVAILABLE");
    }
    for (const listener of listeners) listener();
  }
  const timer = setInterval(refresh, 15_000);
  timer.unref?.();
  refresh();
  return {
    status: () => {
      if (capability.usage && !isManagedVoiceUsageCurrent(capability.usage, now()) && !job)
        refresh();
      return capability;
    },
    onChange(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    refresh,
    retire() {
      generation++;
      job?.abort();
    },
    async transcribe(
      wav: Buffer,
      options: { language?: string; prompt?: string },
      signal: AbortSignal,
    ) {
      if (closed || !ledger || !deps.input.available()) throw new Error("VOICE_UNAVAILABLE");
      if (signal.aborted) throw new Error("VOICE_CANCELLED");
      if (job) throw new Error("VOICE_BUSY");
      const pcm = audio(wav);
      const steady = performance.now();
      tokens = Math.min(20, tokens + Math.max(0, steady - refilledAt) / 3000);
      refilledAt = steady;
      if (tokens < 1) throw new Error("VOICE_BUSY");
      tokens--;
      const abort = new AbortController();
      const cancel = () => abort.abort();
      signal.addEventListener("abort", cancel, { once: true });
      const timeout = setTimeout(cancel, 45_000);
      timeout.unref?.();
      const before = generation;
      job = abort;
      try {
        ledger.charge(pcm.length / 2, now());
        // No cloud provider, token or retry. Submitted duration remains charged on failure/cancel.
        const text = await deps.input.transcribe(pcm, options, abort.signal);
        if (closed || abort.signal.aborted || before !== generation)
          throw new Error("VOICE_CANCELLED");
        if (typeof text !== "string" || text.length > 32_768) throw new Error("VOICE_UNAVAILABLE");
        let published = false;
        const publishUsage = () => {
          if (published) return;
          published = true;
          if (publication) clearTimeout(publication);
          publication = null;
          if (!closed && before === generation) refresh();
        };
        // The STT owner publishes immediately after delivering the accepted final transcript.
        // A consumer which drops that result cannot leave a stale balance indefinitely.
        publication = setTimeout(publishUsage, 0);
        return { text, publishUsage };
      } catch (error) {
        // Never expose native/provider errors, paths or transcripts to speech listeners.
        // eslint-disable-next-line preserve-caught-error
        throw new Error(
          error instanceof Error && /^VOICE_[A-Z_]+$/.test(error.message)
            ? error.message
            : "VOICE_UNAVAILABLE",
        );
      } finally {
        clearTimeout(timeout);
        signal.removeEventListener("abort", cancel);
        job = null;
        if (!publication) refresh();
      }
    },
    close() {
      closed = true;
      generation++;
      job?.abort();
      clearInterval(timer);
      if (publication) clearTimeout(publication);
      ledger?.close();
      listeners.clear();
      capability = managedVoiceUnavailable("VOICE_UNAVAILABLE");
    },
  };
}
