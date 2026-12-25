export interface ChatUnloadSettings {
  autoUnloadHiddenChats?: boolean;
  hiddenChatUnloadGraceMinutes?: number;
  unloadChatsUnderMemoryPressure?: boolean;
  /** Idle minutes before any finished chat, visible or hidden, is unloaded. 0 or absent is Off. */
  idleChatUnloadAfterMinutes?: number;
}

export interface ChatUnloadCandidate {
  labels: Record<string, string>;
  archivedAt?: unknown;
}

export function hiddenChat(candidate: ChatUnloadCandidate): boolean {
  if (candidate.archivedAt) return true;
  if (
    Object.entries(candidate.labels).some(
      ([key, value]) => key.startsWith("amble.open-agent-tab.") && value === "true",
    )
  )
    return false;
  const raw = candidate.labels["amble.chat.visibility"];
  if (!raw || raw.length > 256) return false;
  try {
    const value: unknown = JSON.parse(raw);
    return (
      value !== null && typeof value === "object" && "visible" in value && value.visible === false
    );
  } catch {
    return false;
  }
}

/** Shortest ordinary wait a user may choose; the periodic sweep rechecks every minute. */
export const MIN_IDLE_CHAT_UNLOAD_MINUTES = 1;

/** Explicit user action: the chat is idle now, so no further wait is needed. */
export const EXPLICIT_UNLOAD_GRACE_MS = 0;

function validMinutes(minutes: number | undefined): minutes is number {
  return (
    minutes !== undefined &&
    Number.isSafeInteger(minutes) &&
    minutes >= MIN_IDLE_CHAT_UNLOAD_MINUTES &&
    minutes <= 1440
  );
}

/**
 * The shortest wait among the policies that apply. The idle setting covers visible
 * and hidden chats alike; the hidden-chat and memory-pressure policies keep their
 * own waits. An absent visibility decision retains residency unless the idle
 * setting or pressure was explicitly enabled.
 */
export function automaticChatUnloadGraceMs(
  candidate: ChatUnloadCandidate,
  settings: ChatUnloadSettings,
  underMemoryPressure: boolean,
): number | undefined {
  const waits: number[] = [];
  const hiddenMinutes = settings.hiddenChatUnloadGraceMinutes ?? 10;
  if (validMinutes(hiddenMinutes)) {
    const eligible =
      ((settings.autoUnloadHiddenChats ?? true) && hiddenChat(candidate)) ||
      (settings.unloadChatsUnderMemoryPressure === true && underMemoryPressure);
    if (eligible) waits.push(hiddenMinutes * 60_000);
  }
  if (validMinutes(settings.idleChatUnloadAfterMinutes))
    waits.push(settings.idleChatUnloadAfterMinutes * 60_000);
  return waits.length ? Math.min(...waits) : undefined;
}

export function finishedChatCanUnload(input: {
  status: string;
  ownedWork: boolean;
  externalWork: boolean;
  providerSafety: "safe" | "busy" | "unknown" | undefined;
}): boolean {
  return (
    input.status === "idle" &&
    !input.ownedWork &&
    !input.externalWork &&
    input.providerSafety === "safe"
  );
}
