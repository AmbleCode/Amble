import {
  ManagedVoiceCapabilitySchema,
  isManagedVoiceUsageCurrent,
  type ManagedVoiceCapability,
  type ManagedVoiceUsage,
} from "@getpaseo/protocol/managed-voice";

type ServerInfo = { capabilities?: unknown } | null | undefined;

function managedVoiceCapability(serverInfo: ServerInfo): ManagedVoiceCapability | null {
  const capabilities = serverInfo?.capabilities;
  const parsed = ManagedVoiceCapabilitySchema.safeParse(
    capabilities && typeof capabilities === "object" && "ambleVoice" in capabilities
      ? capabilities.ambleVoice
      : null,
  );
  return parsed.success ? parsed.data : null;
}

/**
 * An older computer can still report account voice (`free` or `pro`), which transcribes at a hosted
 * provider. This app sends it no audio. Expiry is ignored: a stale report is not proof it stopped.
 */
export function hostUsesAccountVoice(serverInfo: ServerInfo): boolean {
  const tier = managedVoiceCapability(serverInfo)?.usage?.tier;
  return tier === "free" || tier === "pro";
}

/** The current allowance of the computer's own speech model, or null. */
export function managedVoiceUsage(
  serverInfo: ServerInfo,
  now = Date.now(),
): ManagedVoiceUsage | null {
  const usage = managedVoiceCapability(serverInfo)?.usage ?? null;
  return usage?.tier === "guest" && isManagedVoiceUsageCurrent(usage, now) ? usage : null;
}

export function managedVoiceAllowed(serverInfo: ServerInfo, now = Date.now()): boolean {
  return managedVoiceUsage(serverInfo, now)?.allowed === true;
}

const ACCOUNT_VOICE_REMOVED =
  "This computer uses cloud voice, which Amble no longer offers. Update Amble on the computer.";
const VOICE_UNAVAILABLE_FALLBACK =
  "Voice is unavailable. Check this computer’s connection and speech setup.";

function voiceUnavailableMessage(code: ManagedVoiceCapability["code"]): string {
  switch (code) {
    case "VOICE_SETUP_REQUIRED":
      return "Voice needs speech set up on this computer.";
    case "VOICE_UNAVAILABLE":
      return "Speech is not ready on this computer. Check its speech setup.";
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

export function managedVoiceMessage(serverInfo: ServerInfo, now = Date.now()): string {
  if (hostUsesAccountVoice(serverInfo)) return ACCOUNT_VOICE_REMOVED;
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
