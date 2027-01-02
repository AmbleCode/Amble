/**
 * Pure rules behind CarPlay: which rows the car shows, which voice state and setup
 * message it names, and whether a tap may start a call. Kept free of React and
 * native modules so the same decisions are tested without a car.
 *
 * Portions Copyright (c) 2026 kaishi00 (MIT). See legal/third-party-notices.txt.
 */

export const CARPLAY_MAX_LIST_ITEMS = 12;
/** With New voice call at the top, a chat list holds twelve rows while driving. */
export const CARPLAY_MAX_SHORTCUTS = 8;
export const CARPLAY_MAX_CHATS = 11;
const MAX_TEXT = 80;
const MAX_ID = 200;
const MAX_PICTURE_URL = 500;

/** Only a local PNG the phone itself wrote may reach the car; anything else is dropped. */
export function cleanPictureUrl(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const url = value.trim();
  if (!url || url.length > MAX_PICTURE_URL) return null;
  return /^file:\/\/\/[^?#]+\.png$/i.test(url) ? url : null;
}

export type CarPlayVoiceState = "ready" | "listening" | "processing" | "responding" | "error";

export type CarPlaySetupIssue =
  | "accessBlocked"
  | "signedOut"
  | "noHost"
  | "hostOffline"
  | "voiceUnavailable"
  | "hostNotReady"
  | "microphoneDenied"
  | "noBots"
  | "callRefused"
  | "audioInterrupted"
  | "turnFailed"
  | "generic";

import type { CarPlayRoutine } from "./routines";

export interface CarPlayHostInput {
  id: string;
  name: string;
  online: boolean;
}

/** An agent in the car's Inbox; `jobs.ts` builds these. */
export interface CarPlayJob {
  id: string;
  title: string;
  detail: string;
  needsYou: boolean;
  idle?: boolean;
  requestId: string | null;
  message: string | null;
  choices: { id: string; label: string; destructive: boolean }[];
}

export interface CarPlayBotInput {
  id: string;
  name: string;
  serverId: string;
  agentId: string;
  hostName: string;
  /** A file:// URL of a PNG of the Bot's Pet, when it has one the phone can draw. */
  picture?: string | null;
  /** The stops of the Bot's ball, drawn when it has no picture. */
  colors?: readonly string[];
}

export interface CarPlayChatInput {
  id: string;
  title: string;
  botId: string;
  botName: string;
  serverId: string;
  agentId: string;
  updatedAt: number;
  archived?: boolean;
}

export interface CarPlayHostRow {
  id: string;
  name: string;
  online: boolean;
}

export interface CarPlayBotRow {
  id: string;
  name: string;
  serverId: string;
  agentId: string;
  hostName: string;
  detail: string;
  /** "Computer offline", "Needs you" or "Working"; null when there is nothing to say. */
  state: string | null;
  picture: string | null;
  colors: readonly string[];
}

export interface CarPlayChatRow {
  id: string;
  title: string;
  detail: string;
  botId: string;
  serverId: string;
  agentId: string;
}

export interface CarPlayVoicePicker {
  botId: string;
  selectedVoiceId: string;
  choices: { id: string; label: string }[];
}

export interface CarPlayVoiceInput {
  phase: "disabled" | "starting" | "listening" | "submitting" | "waiting" | "playing" | "stopping";
  active: boolean;
  muted: boolean;
  activeBotId: string | null;
  chatTitle: string | null;
  error: { issue: CarPlaySetupIssue; message?: string } | null;
  interrupted: boolean;
}

export interface CarPlayBuildInput {
  /** `unknown` until the account status is read; only `signed-out` names signing in. */
  signedIn: boolean | "unknown";
  accessBlocked: boolean;
  admitted: boolean;
  hostsLoaded: boolean;
  hosts: readonly CarPlayHostInput[];
  bots: readonly CarPlayBotInput[];
  chats: readonly CarPlayChatInput[];
  chatsLoading: boolean;
  pinnedChatIds: readonly string[];
  selectedHostId: string | null;
  selectedBotId: string | null;
  activeChatId: string | null;
  voiceAvailable: boolean;
  microphoneDenied: boolean;
  voice: CarPlayVoiceInput;
  /** Agents that wait or work, in the car's order. */
  jobs?: readonly CarPlayJob[];
  /** Saved prompts; the car lists their titles. */
  shortcuts?: readonly { id: string; title: string }[];
  routines?: readonly CarPlayRoutine[];
  /** A call from the car is waiting for its computer to connect. */
  connecting?: boolean;
  voicePicker?: CarPlayVoicePicker | null;
}

export interface CarPlaySnapshot {
  hosts: CarPlayHostRow[];
  bots: CarPlayBotRow[];
  pinnedChats: CarPlayChatRow[];
  recentChats: CarPlayChatRow[];
  selectedHostId: string | null;
  selectedBotId: string | null;
  activeChatId: string | null;
  placeholder: string | null;
  /** Why the Voice tab lists no Bots; null while it lists some. */
  botsPlaceholder: string | null;
  voicePicker: CarPlayVoicePicker | null;
  jobs: CarPlayJob[];
  shortcuts: { id: string; title: string }[];
  routines: CarPlayRoutine[];
  voice: {
    state: CarPlayVoiceState;
    muted: boolean;
    canStopReply: boolean;
    active: boolean;
    starting: boolean;
    activeBotName: string | null;
    activePicture: string | null;
    activeColors: readonly string[];
    chatTitle: string | null;
    errorTitleVariants: string[];
  };
}

function cleanText(value: string, limit = MAX_TEXT): string {
  const trimmed = value.trim().replace(/\s+/g, " ");
  return trimmed.length > limit ? `${trimmed.slice(0, limit - 1).trimEnd()}…` : trimmed;
}

function cleanId(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= MAX_ID ? trimmed : null;
}

/** Driver-safe Error titles for a known setup cause. */
export function setupIssueTitleVariants(issue: CarPlaySetupIssue): string[] {
  switch (issue) {
    case "accessBlocked":
      return ["Access is limited", "Access limited"];
    case "signedOut":
      return ["Not signed in to Amble", "Not signed in"];
    case "noHost":
      return ["No computer is paired with Amble", "No computer paired"];
    case "hostOffline":
      return ["Can't reach your computer", "Computer offline"];
    case "voiceUnavailable":
      return ["Voice is unavailable", "Voice unavailable"];
    case "hostNotReady":
      return ["Voice isn't set up on your computer", "Voice not set up"];
    case "microphoneDenied":
      return ["Amble can't use the microphone", "Microphone not allowed"];
    case "noBots":
      return ["No Bots to call yet", "No Bots"];
    case "callRefused":
      return ["Couldn't start the call", "Call not started"];
    case "audioInterrupted":
      return ["Audio interrupted", "Audio interrupted"];
    case "turnFailed":
      return ["That turn failed", "Turn failed"];
    case "generic":
      return ["Something went wrong", "Error"];
  }
}

/** What stops a call before it starts, from the app's own state. */
export function setupIssueForCarPlay(input: {
  accessBlocked: boolean;
  admitted: boolean;
  signedIn: boolean | "unknown";
  hostsLoaded: boolean;
  hosts: readonly CarPlayHostInput[];
  voiceAvailable: boolean;
  hasCallableBot: boolean;
  microphoneDenied: boolean;
}): CarPlaySetupIssue | null {
  if (input.accessBlocked || !input.admitted) return "accessBlocked";
  if (!input.hostsLoaded) return null;
  if (input.hosts.length === 0) {
    return input.signedIn === false ? "signedOut" : "noHost";
  }
  if (!input.hosts.some((host) => host.online)) return "hostOffline";
  if (!input.voiceAvailable) return "voiceUnavailable";
  if (!input.hasCallableBot) return "noBots";
  if (input.microphoneDenied) return "microphoneDenied";
  return null;
}

export function voiceStateFor(
  input: Pick<CarPlayVoiceInput, "phase" | "active" | "error" | "interrupted">,
): {
  state: CarPlayVoiceState;
  issue: CarPlaySetupIssue | null;
} {
  if (input.interrupted && input.active) {
    return { state: "error", issue: "audioInterrupted" };
  }
  if (input.error) return { state: "error", issue: input.error.issue };
  if (!input.active) return { state: "ready", issue: null };
  switch (input.phase) {
    case "starting":
    case "submitting":
    case "waiting":
    case "stopping":
      return { state: "processing", issue: null };
    case "listening":
      return { state: "listening", issue: null };
    case "playing":
      return { state: "responding", issue: null };
    default:
      return { state: "ready", issue: null };
  }
}

function chatRow(chat: CarPlayChatInput): CarPlayChatRow | null {
  const id = cleanId(chat.id);
  const botId = cleanId(chat.botId);
  const serverId = cleanId(chat.serverId);
  const agentId = cleanId(chat.agentId);
  if (!id || !botId || !serverId || !agentId) return null;
  const title = cleanText(chat.title) || "New chat";
  const botName = cleanText(chat.botName);
  return {
    id,
    title,
    detail: botName,
    botId,
    serverId,
    agentId,
  };
}

function chatList(input: CarPlayBuildInput): {
  pinned: CarPlayChatRow[];
  recent: CarPlayChatRow[];
} {
  const active = input.chats.filter((chat) => !chat.archived);
  const pinnedOrder = new Map(
    input.pinnedChatIds
      .map((id, index) => [id, index] as const)
      .filter(([id]) => typeof id === "string" && id.length > 0),
  );
  const newest = (rows: readonly CarPlayChatInput[]) =>
    [...rows].sort(
      (left, right) => right.updatedAt - left.updatedAt || left.id.localeCompare(right.id),
    );
  const pinned = newest(active.filter((chat) => pinnedOrder.has(chat.id))).sort(
    (left, right) => pinnedOrder.get(left.id)! - pinnedOrder.get(right.id)!,
  );
  const recent = newest(active.filter((chat) => !pinnedOrder.has(chat.id)));
  const rows: CarPlayChatRow[] = [];
  const seen = new Set<string>();
  for (const chat of [...pinned, ...recent]) {
    const row = chatRow(chat);
    if (!row || seen.has(row.id)) continue;
    seen.add(row.id);
    rows.push(row);
    if (rows.length === CARPLAY_MAX_CHATS) break;
  }
  const pinnedCount = Math.min(pinned.filter((chat) => seen.has(chat.id)).length, rows.length);
  return {
    pinned: rows.slice(0, pinnedCount),
    recent: rows.slice(pinnedCount),
  };
}

function shortcutRows(input: CarPlayBuildInput): { id: string; title: string }[] {
  return (input.shortcuts ?? [])
    .slice(0, CARPLAY_MAX_SHORTCUTS)
    .map((row) => ({ id: row.id, title: cleanText(row.title) }));
}

/** A call still being placed, or waiting for its computer, shows as starting. */
function callProgress(
  input: CarPlayBuildInput,
  state: CarPlayVoiceState,
): { state: CarPlayVoiceState; starting: boolean } {
  if (input.connecting) return { state: "processing", starting: true };
  return { state, starting: input.voice.active === true && input.voice.phase === "starting" };
}

function hostRows(input: readonly CarPlayHostInput[]): CarPlayHostRow[] {
  const rows: CarPlayHostRow[] = [];
  for (const host of input) {
    const id = cleanId(host.id);
    if (!id) continue;
    rows.push({
      id,
      name: cleanText(host.name) || "Computer",
      online: host.online,
    });
    if (rows.length === CARPLAY_MAX_LIST_ITEMS) break;
  }
  return rows;
}

/** What a Bot is doing, from the Inbox's agents across all of its chats. */
function botState(input: CarPlayBuildInput, bot: CarPlayBotInput): string | null {
  if (input.hosts.some((host) => host.id === bot.serverId && !host.online)) {
    return "Computer offline";
  }
  const agents = new Set(
    [bot, ...input.chats.filter((chat) => chat.botId === bot.id && !chat.archived)].map(
      (row) => `${row.serverId}:${row.agentId}`,
    ),
  );
  const jobs = (input.jobs ?? []).filter((job) => !job.idle && agents.has(job.id));
  if (jobs.some((job) => job.needsYou)) return "Needs you";
  return jobs.length > 0 ? "Working" : null;
}

function botRows(build: CarPlayBuildInput): CarPlayBotRow[] {
  const input = build.bots;
  const rows: CarPlayBotRow[] = [];
  for (const bot of input) {
    const id = cleanId(bot.id);
    const serverId = cleanId(bot.serverId);
    const agentId = cleanId(bot.agentId);
    if (!id || !serverId || !agentId) continue;
    const hostName = cleanText(bot.hostName) || "Computer";
    const state = botState(build, bot);
    rows.push({
      id,
      name: cleanText(bot.name) || "Bot",
      serverId,
      agentId,
      hostName,
      detail: state ? cleanText(`${state} · ${hostName}`) : hostName,
      state,
      picture: cleanPictureUrl(bot.picture),
      colors: cleanBallColors(bot.colors),
    });
    if (rows.length === CARPLAY_MAX_LIST_ITEMS) break;
  }
  return rows;
}

function chatsPlaceholder(
  input: CarPlayBuildInput,
  hosts: readonly CarPlayHostRow[],
): string | null {
  if (input.accessBlocked) return "Access is limited";
  if (!input.admitted) return "Amble isn't ready yet";
  if (!input.hostsLoaded) return "Loading computers…";
  if (hosts.length === 0) {
    return input.signedIn === false ? "Not signed in to Amble" : "No computer paired";
  }
  if (!hosts.some((host) => host.online)) return "Can't reach your computer";
  const hasChats = input.chats.some((chat) => !chat.archived) && input.chats.length > 0;
  if (input.chatsLoading && !hasChats) return "Loading chats…";
  return null;
}

/** The Bots come from the saved list, so their empty state does not depend on any chat rows. */
function botsPlaceholder(
  input: CarPlayBuildInput,
  hosts: readonly CarPlayHostRow[],
): string | null {
  const blocking = chatsPlaceholder({ ...input, chatsLoading: false }, hosts);
  if (blocking) return blocking;
  return input.chatsLoading ? "Loading Bots…" : "No Bot chats yet";
}

function cleanBallColors(colors: readonly string[] | undefined): readonly string[] {
  return (colors ?? []).filter((color) => /^#[0-9a-fA-F]{6}$/.test(color)).slice(0, 3);
}

function activeBotFields(
  bots: readonly CarPlayBotRow[],
  activeBotId: string | null | undefined,
): { name: string | null; picture: string | null; colors: readonly string[] } {
  const bot = bots.find((row) => row.id === activeBotId);
  return { name: bot?.name ?? null, picture: bot?.picture ?? null, colors: bot?.colors ?? [] };
}

function voicePickerFor(
  input: CarPlayBuildInput,
  selectedBotId: string | null,
): CarPlayVoicePicker | null {
  const picker = input.voicePicker;
  if (!input.admitted || input.accessBlocked || picker?.botId !== selectedBotId) return null;
  return picker ?? null;
}

export function buildCarPlaySnapshot(input: CarPlayBuildInput): CarPlaySnapshot {
  const hosts = hostRows(input.hosts);
  const bots = botRows(input);
  const selectedHostId =
    hosts.find((host) => host.id === input.selectedHostId)?.id ??
    hosts.find((host) => host.online)?.id ??
    hosts[0]?.id ??
    null;
  const selectedBotId =
    bots.find((bot) => bot.id === input.selectedBotId)?.id ??
    bots.find((bot) => bot.id === input.voice.activeBotId)?.id ??
    bots[0]?.id ??
    null;
  const chats = chatList(input);
  const voice = voiceStateFor(input.voice);
  const issueFromSetup = setupIssueForCarPlay({
    accessBlocked: input.accessBlocked,
    admitted: input.admitted,
    signedIn: input.signedIn,
    hostsLoaded: input.hostsLoaded,
    hosts,
    voiceAvailable: input.voiceAvailable,
    hasCallableBot: bots.length > 0,
    microphoneDenied: input.microphoneDenied,
  });
  const errorIssue = voice.issue ?? issueFromSetup;
  const errorTitleVariants =
    voice.state === "error" ? setupIssueTitleVariants(errorIssue ?? "generic") : [];
  const placeholder = chatsPlaceholder(input, hosts);
  const active = activeBotFields(bots, input.voice.activeBotId);
  const chatTitle = input.voice.chatTitle ? cleanText(input.voice.chatTitle, 80) : null;
  return {
    hosts,
    bots,
    pinnedChats: chats.pinned,
    recentChats: chats.recent,
    selectedHostId,
    selectedBotId,
    activeChatId: cleanId(input.activeChatId),
    placeholder,
    botsPlaceholder: bots.length > 0 ? null : botsPlaceholder(input, hosts),
    voicePicker: voicePickerFor(input, selectedBotId),
    jobs: (input.jobs ?? []).slice(0, CARPLAY_MAX_LIST_ITEMS),
    shortcuts: shortcutRows(input),
    routines: (input.routines ?? [])
      .slice(0, CARPLAY_MAX_LIST_ITEMS)
      .map((row) =>
        Object.assign({}, row, { title: cleanText(row.title), detail: cleanText(row.detail) }),
      ),
    voice: {
      ...callProgress(input, voice.state),
      muted: input.voice.muted === true,
      canStopReply: input.voice.phase === "playing",
      active: input.voice.active,
      activeBotName: active.name,
      activePicture: active.picture,
      activeColors: active.colors,
      chatTitle,
      errorTitleVariants,
    },
  };
}

export interface CarPlayStartTarget {
  botId: string;
  serverId: string;
  agentId: string;
  chatId?: string;
}

export type CarPlayStartDecision =
  | { kind: "start"; target: CarPlayStartTarget }
  | { kind: "wait"; message: string }
  | { kind: "refuse"; issue: CarPlaySetupIssue; message: string };

/** Applies the same access, voice, computer and microphone checks as the call button. */
/**
 * The Bot a call from the car goes to. A tapped Bot that has since gone gives none, never
 * another Bot; without a tap it is the selected one, else the first.
 */
export function pickCarPlayBot<Bot extends { id: string }>(
  bots: readonly Bot[],
  wanted: { tapped?: string; selected: string | null },
): Bot | undefined {
  if (wanted.tapped) return bots.find((bot) => bot.id === wanted.tapped);
  return bots.find((bot) => bot.id === wanted.selected) ?? bots[0];
}

export function decideCarPlayStart(input: {
  target: CarPlayStartTarget | null;
  admitted: boolean;
  accessBlocked: boolean;
  botsReady: boolean;
  voiceAvailable: boolean;
  activeCall: boolean;
  activeServerId: string | null;
  activeAgentId: string | null;
  hostOnline: boolean;
  voiceReadiness: string | null;
  microphoneDenied: boolean;
}): CarPlayStartDecision {
  if (input.accessBlocked || !input.admitted)
    return {
      kind: "refuse",
      issue: "accessBlocked",
      message: "Access is limited on your iPhone.",
    };
  if (!input.botsReady) return { kind: "wait", message: "Loading your Bots…" };
  if (!input.target)
    return {
      kind: "refuse",
      issue: "noBots",
      message: "Add a Bot on your iPhone first.",
    };
  if (!input.voiceAvailable)
    return {
      kind: "refuse",
      issue: "voiceUnavailable",
      message: "Voice is unavailable on this device.",
    };
  const sameCall =
    input.activeCall &&
    input.activeServerId === input.target.serverId &&
    input.activeAgentId === input.target.agentId;
  if (input.activeCall && !sameCall)
    return {
      kind: "refuse",
      issue: "callRefused",
      message: "End the active call before calling a Bot.",
    };
  if (!input.hostOnline)
    return {
      kind: "refuse",
      issue: "hostOffline",
      message: "Amble could not reach this Bot's computer.",
    };
  if (input.voiceReadiness)
    return {
      kind: "refuse",
      issue: "hostNotReady",
      message: input.voiceReadiness,
    };
  if (input.microphoneDenied)
    return {
      kind: "refuse",
      issue: "microphoneDenied",
      message: "Allow microphone access in iPhone Settings and try again.",
    };
  return { kind: "start", target: input.target };
}

export interface CarPlayInterruptionState {
  interrupted: boolean;
  error: { issue: CarPlaySetupIssue; message?: string } | null;
}

/**
 * How the car follows an audio interruption (a phone call, Siri, another app's audio).
 * `began` shows Error while a call is live; `ended` (the system said to resume) returns to the
 * live voice state; `blocked` (it ended without a resume) leaves the call stopped, so the car
 * keeps naming the cause and offers Listen instead of falling back to a silent Ready.
 */
export function applyCarPlayInterruption(
  current: CarPlayInterruptionState,
  phase: "began" | "ended" | "blocked",
  callLive: boolean,
): CarPlayInterruptionState {
  switch (phase) {
    case "began":
      return callLive ? { ...current, interrupted: true } : current;
    case "ended":
      return { ...current, interrupted: false };
    case "blocked":
      return callLive
        ? { interrupted: false, error: { issue: "audioInterrupted" } }
        : { ...current, interrupted: false };
  }
}

/**
 * A call the car started ends when the car disconnects and the phone's screen is not up, so a
 * call nobody can see or end is not left running. A call the phone started is never ended here.
 */
export function endsCallOnCarDisconnect(input: {
  startedFromCar: boolean;
  phoneInForeground: boolean | undefined;
}): boolean {
  return input.startedFromCar && input.phoneInForeground !== true;
}
