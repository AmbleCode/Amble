import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import type { SongKnowledgeAnyRequest } from "@getpaseo/protocol/song-knowledge";
import type {
  SongBotAccessRequest,
  SongConnectionsRequest,
} from "@getpaseo/protocol/song-connections";
import type { SongBotMemorySourceRequest } from "@getpaseo/protocol/song-bot-memory-source";
import type { SongLearningRequest } from "@getpaseo/protocol/song-learning";
import type {
  SongComputerPolicyRequest,
  SongComputerAutoReviewRequest,
  SongComputerRequest,
} from "@getpaseo/protocol/song-computer";
import type { SongLiveBrowserRequest } from "@getpaseo/protocol/song-live-browser";
import type { SongBotDesktopRequest } from "@getpaseo/protocol/song-bot-desktop";
import type { SongOwnerApprovalsRequest } from "@getpaseo/protocol/song-owner-approvals";
import type { SongRuntimeRequest } from "@getpaseo/protocol/song-runtime";
import type { SongResearchRequest } from "@getpaseo/protocol/song-research";
import type { SongSlackToolsRequest } from "@getpaseo/protocol/song-slack-tools";

function supportsParity(
  serverId: string,
  flag:
    | "songLearning"
    | "songComputerActions"
    | "songRuntime"
    | "songResearch"
    | "songSlackTools"
    | "songLiveBrowser"
    | "songTeachDrafts"
    | "songOwnerApprovals"
    | "songHostBrowser"
    | "botCloudDesktop",
) {
  const runtime = getHostRuntimeStore();
  const client = runtime.getClient(serverId);
  return (
    !!client &&
    isHostRuntimeConnected(runtime.getSnapshot(serverId)) &&
    client.getLastServerInfoMessage()?.features?.[flag] === true
  );
}
export const supportsBotsLearning = (serverId: string) => supportsParity(serverId, "songLearning");
export const supportsBotsComputer = (serverId: string) =>
  supportsParity(serverId, "songComputerActions");
// COMPAT(songLiveBrowser): absent hosts keep the static screenshot card.
export const supportsBotsLiveBrowser = (serverId: string) =>
  supportsParity(serverId, "songLiveBrowser");
// COMPAT(songTeachDrafts, ADR-0162): absent hosts keep no recorded lessons and receive no draft actions.
export const supportsBotsTeachDrafts = (serverId: string) =>
  supportsParity(serverId, "songTeachDrafts");
// COMPAT(songOwnerApprovals): absent hosts have no agent-prepared Chords changes (ADR-0108).
export const supportsBotsOwnerApprovals = (serverId: string) =>
  supportsParity(serverId, "songOwnerApprovals");
// COMPAT(songHostBrowser): absent hosts offer no daemon-owned headless bot browser.
export const supportsBotsHostBrowser = (serverId: string) =>
  supportsParity(serverId, "songHostBrowser");
// COMPAT(botCloudDesktop): absent hosts have no bot cloud desktop and receive no request.
export const supportsBotCloudDesktop = (serverId: string) =>
  supportsParity(serverId, "botCloudDesktop");
export const supportsBotsRuntime = (serverId: string) => supportsParity(serverId, "songRuntime");
export const supportsBotsResearch = (serverId: string) => supportsParity(serverId, "songResearch");
export const supportsBotsSlackTools = (serverId: string) =>
  supportsParity(serverId, "songSlackTools");

async function parityRequest<Result>(
  serverId: string,
  supported: (id: string) => boolean,
  execute: (
    client: NonNullable<ReturnType<ReturnType<typeof getHostRuntimeStore>["getClient"]>>,
  ) => Promise<Result>,
) {
  const runtime = getHostRuntimeStore();
  const client = runtime.getClient(serverId);
  if (!client || !supported(serverId)) throw new Error("SONG_CAPABILITY_UNAVAILABLE");
  const result = await execute(client);
  if (runtime.getClient(serverId) !== client || !supported(serverId))
    throw new Error("SONG_CAPABILITY_RESULT_UNCERTAIN");
  return result;
}
export const requestBotsLearning = (serverId: string, request: SongLearningRequest) =>
  parityRequest(serverId, supportsBotsLearning, (client) => client.songLearning(request));
export const requestBotsComputer = (serverId: string, request: SongComputerRequest) =>
  parityRequest(serverId, supportsBotsComputer, (client) => client.songComputer(request));
// COMPAT(songComputerPolicy, ADR-0173): an older host rejects the policy actions itself.
export const requestBotsComputerPolicy = (serverId: string, request: SongComputerPolicyRequest) =>
  parityRequest(serverId, supportsBotsComputer, (client) => client.songComputerPolicy(request));
// COMPAT(songComputerAutoReview, ADR-0185): an older host rejects these actions itself.
export const requestBotsComputerAutoReview = (
  serverId: string,
  request: SongComputerAutoReviewRequest,
) =>
  parityRequest(serverId, supportsBotsComputer, (client) => client.songComputerAutoReview(request));
export const requestBotsLiveBrowser = (serverId: string, request: SongLiveBrowserRequest) =>
  parityRequest(serverId, supportsBotsLiveBrowser, (client) => client.songLiveBrowser(request));
// COMPAT(songTeachDrafts, ADR-0162): draft actions are sent only to a host that advertises them.
export const requestBotsTeachDraft = (serverId: string, request: SongLiveBrowserRequest) =>
  parityRequest(serverId, supportsBotsTeachDrafts, (client) => client.songLiveBrowser(request));
export const requestBotDesktop = (serverId: string, request: SongBotDesktopRequest) =>
  parityRequest(serverId, supportsBotCloudDesktop, (client) => client.songBotDesktop(request));
export const requestBotsOwnerApprovals = (serverId: string, request: SongOwnerApprovalsRequest) =>
  parityRequest(serverId, supportsBotsOwnerApprovals, (client) =>
    client.songOwnerApprovals(request),
  );
export const requestBotsRuntime = (serverId: string, request: SongRuntimeRequest) =>
  parityRequest(serverId, supportsBotsRuntime, (client) => client.songRuntime(request));
export const requestBotsResearch = (serverId: string, request: SongResearchRequest) =>
  parityRequest(serverId, supportsBotsResearch, (client) => client.songResearch(request));
export const requestBotsSlackTools = (serverId: string, request: SongSlackToolsRequest) =>
  parityRequest(serverId, supportsBotsSlackTools, (client) => client.songSlackTools(request));

export function supportsBotsKnowledge(serverId: string) {
  const runtime = getHostRuntimeStore();
  const client = runtime.getClient(serverId);
  return (
    !!client &&
    isHostRuntimeConnected(runtime.getSnapshot(serverId)) &&
    client.getLastServerInfoMessage()?.features?.songKnowledge === true
  );
}
export function supportsBotsConnections(serverId: string) {
  const runtime = getHostRuntimeStore();
  const client = runtime.getClient(serverId);
  return (
    !!client &&
    isHostRuntimeConnected(runtime.getSnapshot(serverId)) &&
    client.getLastServerInfoMessage()?.features?.songConnections === true
  );
}
export async function requestBotsKnowledge(serverId: string, request: SongKnowledgeAnyRequest) {
  const runtime = getHostRuntimeStore();
  const client = runtime.getClient(serverId);
  if (!client || !supportsBotsKnowledge(serverId)) throw new Error("SONG_KNOWLEDGE_UNAVAILABLE");
  const result = await client.songKnowledge(request);
  if (runtime.getClient(serverId) !== client || !supportsBotsKnowledge(serverId))
    throw new Error("SONG_KNOWLEDGE_RESULT_UNCERTAIN");
  return result;
}
/** COMPAT(songBotAccess, ADR-0360): computer-wide Bot connection settings. */
export async function requestBotAccess(serverId: string, request: SongBotAccessRequest) {
  const runtime = getHostRuntimeStore();
  const client = runtime.getClient(serverId);
  if (!client || !isHostRuntimeConnected(runtime.getSnapshot(serverId)))
    throw new Error("SONG_CONNECTIONS_UNAVAILABLE");
  const result = await client.songBotAccess(request);
  if (runtime.getClient(serverId) !== client) throw new Error("SONG_CONNECTIONS_UNKNOWN");
  return result;
}
/** ADR-0349: the computer keeps memory from one connected app per Bot, and can seal a source. */
export function supportsBotsAppMemory(serverId: string) {
  const features = getHostRuntimeStore().getClient(serverId)?.getLastServerInfoMessage()?.features;
  return (
    supportsBotsConnections(serverId) &&
    features?.botMemorySource === true &&
    features.songConnectionsV2 === true
  );
}
export async function requestBotsAppMemory(serverId: string, request: SongBotMemorySourceRequest) {
  const runtime = getHostRuntimeStore();
  const client = runtime.getClient(serverId);
  if (!client || !supportsBotsAppMemory(serverId))
    throw new Error("SONG_MEMORY_SOURCE_UNAVAILABLE");
  const result = await client.songBotMemorySource(request);
  if (runtime.getClient(serverId) !== client || !supportsBotsAppMemory(serverId))
    throw new Error("SONG_MEMORY_SOURCE_UNAVAILABLE");
  return result;
}
export async function requestBotsConnections(serverId: string, request: SongConnectionsRequest) {
  const runtime = getHostRuntimeStore();
  const client = runtime.getClient(serverId);
  if (!client || !supportsBotsConnections(serverId))
    throw new Error("SONG_CONNECTIONS_UNAVAILABLE");
  const result = await client.songConnections(request);
  if (runtime.getClient(serverId) !== client || !supportsBotsConnections(serverId))
    throw new Error("SONG_CONNECTIONS_UNKNOWN");
  return result;
}
