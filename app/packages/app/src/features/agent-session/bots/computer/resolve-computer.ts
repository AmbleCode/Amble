import type { Dot, DotChat, DotsData, BotsComputerBinding } from "../model";

/**
 * The computer a person moved the Bot to, while no chat has been created since. Once a chat exists
 * after the move, the chats decide again, so a move can never override work that started elsewhere.
 */
export function activeMove(
  dotId: string,
  chats: readonly Pick<DotChat, "dotId" | "createdAt">[],
  runsOn: DotsData["runsOn"],
): string | null {
  const move = runsOn?.[dotId];
  if (!move) return null;
  return chats.some((chat) => chat.dotId === dotId && chat.createdAt > move.at)
    ? null
    : move.serverId;
}

/**
 * A bot runs on the computer its chat was started on. Precedence: a move made in the Bot's
 * settings that no later chat has overtaken, then the newest chat with a host, then the model
 * binding, then the legacy saved destination.
 * `chats` is ordered oldest first, as in DotsData.
 */
export function resolveDotComputerServerId(
  dot: Pick<Dot, "id" | "modelBinding" | "computerBinding"> | null | undefined,
  chats: readonly Pick<DotChat, "dotId" | "serverId" | "createdAt">[],
  runsOn?: DotsData["runsOn"],
): string | null {
  if (!dot) return null;
  const moved = activeMove(dot.id, chats, runsOn);
  if (moved) return moved;
  for (let index = chats.length - 1; index >= 0; index -= 1) {
    const chat = chats[index]!;
    if (chat.dotId === dot.id && chat.serverId) return chat.serverId;
  }
  return dot.modelBinding?.serverId ?? dot.computerBinding?.serverId ?? null;
}

/** The computer supplying the voices shown in a Bot's settings. */
export function botVoiceComputerId(dot: Dot, data: DotsData): string | null {
  return (
    dot.profileBinding?.serverId ??
    dot.modelBinding?.serverId ??
    dot.computerBinding?.serverId ??
    resolveDotComputerServerId(dot, data.chats, data.runsOn)
  );
}

/**
 * The computer the open Bots surface belongs to: the open Space's host on the Spaces tab,
 * otherwise the open Bot's computer or profile host. Null when nothing names a computer (the
 * overview), so a caller can keep the last one it showed. The theme scope and the global Bot look
 * both read this, so they follow the same computer.
 */
export function resolveBotsSurfaceServerId(
  data: Pick<
    DotsData,
    "tab" | "selectedSpaceId" | "selectedDotId" | "spaces" | "dots" | "chats" | "runsOn"
  >,
): string | null {
  const space = data.spaces.find((entry) => entry.id === data.selectedSpaceId);
  const dot = data.dots.find((entry) => entry.id === data.selectedDotId);
  return data.tab === "spaces"
    ? (space?.hostBinding?.serverId ?? null)
    : (resolveDotComputerServerId(dot, data.chats, data.runsOn) ??
        dot?.profileBinding?.serverId ??
        null);
}

/**
 * The computer Bots settings should read its owner panels from. The selected Bot's own computer
 * wins (including a move and its profile host), then any saved chat, then a reachable computer.
 * The last fallback keeps the owner-only import preview reachable before any Bot has a chat.
 */
export function resolveBotsSettingsServerId(
  data: Pick<DotsData, "selectedDotId" | "dots" | "chats" | "runsOn">,
  profileHostId: string | null | undefined,
  hosts: readonly { serverId: string; available?: boolean }[] | undefined,
): string | null {
  const selected = data.dots.find((dot) => dot.id === data.selectedDotId);
  if (selected) {
    const resolved = resolveDotComputerServerId(selected, data.chats, data.runsOn);
    if (resolved) return resolved;
    if (selected.profileBinding?.serverId) return selected.profileBinding.serverId;
  }
  if (profileHostId) return profileHostId;
  for (let index = data.chats.length - 1; index >= 0; index -= 1) {
    const serverId = data.chats[index]!.serverId;
    if (serverId) return serverId;
  }
  return hosts?.find((host) => host.available)?.serverId ?? hosts?.[0]?.serverId ?? null;
}

/**
 * The destination in effect on the resolved computer. A saved destination for a different
 * computer is stale: it stays stored untouched but supplies no workspace or source.
 */
export function effectiveComputerBinding(
  dot: Pick<Dot, "computerBinding"> | null | undefined,
  serverId: string | null,
): BotsComputerBinding | null {
  if (!serverId) return null;
  const saved = dot?.computerBinding;
  return saved?.serverId === serverId ? saved : { serverId, workspaceId: null, source: null };
}
