import {
  ManagedVoiceCapabilitySchema,
  isManagedVoiceUsageCurrent,
  type ManagedVoiceCapability,
  type ManagedVoiceUsage,
} from "@getpaseo/protocol/managed-voice";
import {
  ManagedVoiceDailySchema,
  isManagedVoiceDailyCurrent,
  type ManagedVoiceDaily,
} from "@getpaseo/protocol/managed-voice-daily";

function managedVoiceCapability(
  serverInfo: { capabilities?: unknown } | null | undefined,
): ManagedVoiceCapability | null {
  const capabilities = serverInfo?.capabilities;
  const parsed = ManagedVoiceCapabilitySchema.safeParse(
    capabilities && typeof capabilities === "object" && "ambleVoice" in capabilities
      ? capabilities.ambleVoice
      : null,
  );
  return parsed.success ? parsed.data : null;
}

export function managedVoiceUsage(
  serverInfo: { capabilities?: unknown } | null | undefined,
  now = Date.now(),
): ManagedVoiceUsage | null {
  const usage = managedVoiceCapability(serverInfo)?.usage ?? null;
  return usage && isManagedVoiceUsageCurrent(usage, now) ? usage : null;
}

/**
 * The finite daily allowance (hosted Free 0 min, Premium and Pro 15), a sibling capability
 * that carries what the strict v1 usage object cannot. Null on an older daemon, in
 * which case the v1 allowance is the only source.
 */
export function managedVoiceDaily(
  serverInfo: { capabilities?: unknown } | null | undefined,
  now = Date.now(),
): ManagedVoiceDaily | null {
  const capabilities = serverInfo?.capabilities;
  const parsed = ManagedVoiceDailySchema.safeParse(
    capabilities && typeof capabilities === "object" && "ambleVoiceDaily" in capabilities
      ? capabilities.ambleVoiceDaily
      : null,
  );
  const daily = parsed.success ? parsed.data : null;
  return daily && isManagedVoiceDailyCurrent(daily, now) ? daily : null;
}

/**
 * Effective allowance: the finite daily cap when the daemon advertises it, otherwise
 * the v1 allowance. Capture flows must use this, not `usage.allowed`, so a capped paid
 * host is stopped even though the v1 object still reports a paid plan as unbounded.
 */
export function managedVoiceAllowed(
  serverInfo: { capabilities?: unknown } | null | undefined,
  now = Date.now(),
): boolean {
  const daily = managedVoiceDaily(serverInfo, now);
  if (daily) return daily.allowed;
  return managedVoiceUsage(serverInfo, now)?.allowed === true;
}

const VOICE_UNAVAILABLE_FALLBACK =
  "Voice is unavailable. Check this host’s connection and local speech setup, or sign in for cloud voice.";

/**
 * A host with no current usage still says which reason it advertised, so the hint
 * points at what is actually missing instead of always implying an account is needed.
 * Legacy, malformed or stale capabilities keep the combined fallback.
 */
function voiceUnavailableMessage(code: ManagedVoiceCapability["code"]): string {
  switch (code) {
    case "VOICE_SETUP_REQUIRED":
      return "Voice needs local speech set up on this host, or sign in for cloud voice.";
    case "VOICE_AUTH_REQUIRED":
      return "Voice is unavailable. Sign in for cloud voice, or set up local speech on this host.";
    case "VOICE_UNAVAILABLE":
      return "Local speech is not ready on this host. Check its speech setup, or sign in for cloud voice.";
    default:
      return VOICE_UNAVAILABLE_FALLBACK;
  }
}

function resetMessage(resetAt: string, now: number): string {
  const remainingMs = Date.parse(resetAt) - now;
  if (remainingMs < 60_000) return "Voice usage will reset in less than a minute.";
  const unit = remainingMs >= 3_600_000 ? "hour" : "minute";
  const unitMs = remainingMs >= 3_600_000 ? 3_600_000 : 60_000;
  const count = Math.ceil(remainingMs / unitMs);
  const suffix = count === 1 ? "" : "s";
  return `Voice usage will reset in ${count} ${unit}${suffix}.`;
}

export function managedVoiceMessage(
  serverInfo: { capabilities?: unknown } | null | undefined,
  now = Date.now(),
): string {
  // The finite daily allowance is authoritative when present, so a capped paid host
  // reports exhaustion even though the v1 object still says Pro is unbounded.
  const daily = managedVoiceDaily(serverInfo, now);
  if (daily && !daily.allowed) return resetMessage(daily.resetAt, now);
  const usage = managedVoiceUsage(serverInfo, now);
  if (!usage) {
    const capability = managedVoiceCapability(serverInfo);
    return capability && capability.usage === null
      ? voiceUnavailableMessage(capability.code)
      : VOICE_UNAVAILABLE_FALLBACK;
  }
  if (usage.allowed) return "";
  return resetMessage(usage.resetAt, now);
}
