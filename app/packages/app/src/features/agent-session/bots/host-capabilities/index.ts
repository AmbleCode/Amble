import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import type { BotKnowledgeAnyRequest } from "@getpaseo/protocol/bot-knowledge";
import type { BotAccessRequest, BotConnectionsRequest } from "@getpaseo/protocol/bot-connections";
import type { BotMemorySourceRequest } from "@getpaseo/protocol/bot-memory-source";
import type { BotLearningRequest } from "@getpaseo/protocol/bot-learning";
import type {
  BotComputerPolicyRequest,
  BotComputerBrowserLogRequest,
  BotComputerSignInsRequest,
  BotComputerAutoReviewRequest,
  BotComputerRequest,
} from "@getpaseo/protocol/bot-computer";
import type { BotLiveBrowserRequest } from "@getpaseo/protocol/bot-live-browser";
import type { BotDesktopRequest } from "@getpaseo/protocol/bot-desktop";
import type { BotOwnerApprovalsRequest } from "@getpaseo/protocol/bot-owner-approvals";
import type {
  BotNotifyRequest,
  BotPauseRequest,
  BotRuntimeRequest,
} from "@getpaseo/protocol/bot-runtime";
import type { BotResearchRequest } from "@getpaseo/protocol/bot-research";
import type { BotSlackToolsRequest } from "@getpaseo/protocol/bot-slack-tools";
import type { BotRunSchedule } from "@getpaseo/protocol/bot-creation";

function supportsParity(
  serverId: string,
  flag:
    | "botLearning"
    | "botComputerActions"
    | "botComputerErase"
    | "botComputerBrowserLog"
    | "botComputerSignIns"
    | "botRuntime"
    | "botPause"
    | "botResearch"
    | "botSlackTools"
    | "botLiveBrowser"
    | "botTeachDrafts"
    | "botOwnerApprovals"
    | "botHostBrowser"
    | "botCloudDesktop"
    | "botNotifications"
    | "botRecentLooks",
) {
  const runtime = getHostRuntimeStore();
  const client = runtime.getClient(serverId);
  return (
    !!client &&
    isHostRuntimeConnected(runtime.getSnapshot(serverId)) &&
    client.getLastServerInfoMessage()?.features?.[flag] === true
  );
}
export const supportsBotsLearning = (serverId: string) => supportsParity(serverId, "botLearning");
export const supportsBotsComputer = (serverId: string) =>
  supportsParity(serverId, "botComputerActions");
// COMPAT(botLiveBrowser): absent hosts keep the static screenshot card.
export const supportsBotsLiveBrowser = (serverId: string) =>
  supportsParity(serverId, "botLiveBrowser");
// COMPAT(botTeachDrafts, ADR-0162): absent hosts keep no recorded lessons and receive no draft actions.
export const supportsBotsTeachDrafts = (serverId: string) =>
  supportsParity(serverId, "botTeachDrafts");
// COMPAT(botOwnerApprovals): absent hosts have no agent-prepared Chords changes (ADR-0108).
export const supportsBotsOwnerApprovals = (serverId: string) =>
  supportsParity(serverId, "botOwnerApprovals");
// COMPAT(botHostBrowser): absent hosts offer no daemon-owned headless bot browser.
export const supportsBotsHostBrowser = (serverId: string) =>
  supportsParity(serverId, "botHostBrowser");
// COMPAT(botCloudDesktop): absent hosts have no bot cloud desktop and receive no request.
export const supportsBotCloudDesktop = (serverId: string) =>
  supportsParity(serverId, "botCloudDesktop");
export const supportsBotsRuntime = (serverId: string) => supportsParity(serverId, "botRuntime");
// COMPAT(botNotifications): added in 0.2.10. Never sent to a host that does not offer it.
export const supportsBotNotifications = (serverId: string) =>
  supportsParity(serverId, "botNotifications");
export const requestBotNotifyLevels = (serverId: string, request: BotNotifyRequest) =>
  parityRequest(serverId, supportsBotNotifications, (client) => client.botNotifyLevels(request));
// COMPAT(botPause): added in 0.2.10. Never sent to a host that does not offer it.
export const supportsBotPause = (serverId: string) => supportsParity(serverId, "botPause");
export const requestBotPauses = (serverId: string, request: BotPauseRequest) =>
  parityRequest(serverId, supportsBotPause, (client) => client.botPauses(request));
// COMPAT(botRecentLooks): added in 0.2.10. Never sent to a host that does not offer it.
export const supportsBotRecentLooks = (serverId: string) =>
  supportsParity(serverId, "botRecentLooks");
export const requestBotRecentLooks = (serverId: string, agentIds: string[]) =>
  parityRequest(serverId, supportsBotRecentLooks, (client) => client.botRecentLooks(agentIds));
export const supportsBotsResearch = (serverId: string) => supportsParity(serverId, "botResearch");
export const supportsBotsSlackTools = (serverId: string) =>
  supportsParity(serverId, "botSlackTools");

async function parityRequest<Result>(
  serverId: string,
  supported: (id: string) => boolean,
  execute: (
    client: NonNullable<ReturnType<ReturnType<typeof getHostRuntimeStore>["getClient"]>>,
  ) => Promise<Result>,
) {
  const runtime = getHostRuntimeStore();
  const client = runtime.getClient(serverId);
  if (!client || !supported(serverId)) throw new Error("BOT_CAPABILITY_UNAVAILABLE");
  const result = await execute(client);
  if (runtime.getClient(serverId) !== client || !supported(serverId))
    throw new Error("BOT_CAPABILITY_RESULT_UNCERTAIN");
  return result;
}
export const requestBotsLearning = (serverId: string, request: BotLearningRequest) =>
  parityRequest(serverId, supportsBotsLearning, (client) => client.botLearning(request));
export const requestBotsComputer = (serverId: string, request: BotComputerRequest) =>
  parityRequest(serverId, supportsBotsComputer, (client) => client.botComputer(request));
// COMPAT(botComputerBrowserLog): added in 0.2.10. Never sent to a host that does not offer it.
export const supportsBotsComputerBrowserLog = (serverId: string) =>
  supportsParity(serverId, "botComputerBrowserLog");
export const requestBotsComputerBrowserLog = (
  serverId: string,
  target: Omit<BotComputerBrowserLogRequest, "action">,
) =>
  parityRequest(serverId, supportsBotsComputerBrowserLog, (client) =>
    client.botComputerBrowserLog(target),
  );
// COMPAT(botComputerSignIns): added in 0.2.10. Never sent to a host that does not offer it.
export const supportsBotsComputerSignIns = (serverId: string) =>
  supportsParity(serverId, "botComputerSignIns");
export const requestBotsComputerSignIns = (serverId: string, request: BotComputerSignInsRequest) =>
  parityRequest(serverId, supportsBotsComputerSignIns, (client) =>
    client.botComputerSignIns(request),
  );
// COMPAT(botComputerErase): added in 0.2.9. Never sent to a host that does not offer it.
export const supportsBotsComputerErase = (serverId: string) =>
  supportsParity(serverId, "botComputerErase");
export const requestBotsComputerErase = (serverId: string, dotId: string) =>
  parityRequest(serverId, supportsBotsComputerErase, (client) =>
    client.botComputerErase({ serverId, dotId }),
  );
// COMPAT(botComputerPolicy, ADR-0173): an older host rejects the policy actions itself.
export const requestBotsComputerPolicy = (serverId: string, request: BotComputerPolicyRequest) =>
  parityRequest(serverId, supportsBotsComputer, (client) => client.botComputerPolicy(request));
// COMPAT(botComputerAutoReview, ADR-0185): an older host rejects these actions itself.
export const requestBotsComputerAutoReview = (
  serverId: string,
  request: BotComputerAutoReviewRequest,
) =>
  parityRequest(serverId, supportsBotsComputer, (client) => client.botComputerAutoReview(request));
export const requestBotsLiveBrowser = (serverId: string, request: BotLiveBrowserRequest) =>
  parityRequest(serverId, supportsBotsLiveBrowser, (client) => client.botLiveBrowser(request));
// COMPAT(botTeachDrafts, ADR-0162): draft actions are sent only to a host that advertises them.
export const requestBotsTeachDraft = (serverId: string, request: BotLiveBrowserRequest) =>
  parityRequest(serverId, supportsBotsTeachDrafts, (client) => client.botLiveBrowser(request));
export const requestBotDesktop = (serverId: string, request: BotDesktopRequest) =>
  parityRequest(serverId, supportsBotCloudDesktop, (client) => client.botDesktop(request));
export const requestBotsOwnerApprovals = (serverId: string, request: BotOwnerApprovalsRequest) =>
  parityRequest(serverId, supportsBotsOwnerApprovals, (client) =>
    client.botOwnerApprovals(request),
  );
export const requestBotsRuntime = (serverId: string, request: BotRuntimeRequest) =>
  parityRequest(serverId, supportsBotsRuntime, (client) => client.botRuntime(request));
export const requestBotsResearch = (serverId: string, request: BotResearchRequest) =>
  parityRequest(serverId, supportsBotsResearch, (client) => client.botResearch(request));
export const requestBotsSlackTools = (serverId: string, request: BotSlackToolsRequest) =>
  parityRequest(serverId, supportsBotsSlackTools, (client) => client.botSlackTools(request));

export function supportsBotsKnowledge(serverId: string) {
  const runtime = getHostRuntimeStore();
  const client = runtime.getClient(serverId);
  return (
    !!client &&
    isHostRuntimeConnected(runtime.getSnapshot(serverId)) &&
    client.getLastServerInfoMessage()?.features?.botKnowledge === true
  );
}
/** COMPAT(botReportDelete): the computer can remove one report. */
export function supportsBotReportDelete(serverId: string) {
  return (
    supportsBotsKnowledge(serverId) &&
    getHostRuntimeStore().getClient(serverId)?.getLastServerInfoMessage()?.features
      ?.botReportDelete === true
  );
}
/** COMPAT(botMemoryCuration): the computer keeps which memories are pinned and archived. */
export function supportsBotsMemoryCuration(serverId: string) {
  return (
    supportsBotsKnowledge(serverId) &&
    getHostRuntimeStore().getClient(serverId)?.getLastServerInfoMessage()?.features
      ?.botMemoryCuration === true
  );
}
export function supportsBotsConnections(serverId: string) {
  const runtime = getHostRuntimeStore();
  const client = runtime.getClient(serverId);
  return (
    !!client &&
    isHostRuntimeConnected(runtime.getSnapshot(serverId)) &&
    client.getLastServerInfoMessage()?.features?.botConnections === true
  );
}
export async function requestBotsKnowledge(serverId: string, request: BotKnowledgeAnyRequest) {
  const runtime = getHostRuntimeStore();
  const client = runtime.getClient(serverId);
  if (!client || !supportsBotsKnowledge(serverId)) throw new Error("BOT_KNOWLEDGE_UNAVAILABLE");
  const result = await client.botKnowledge(request);
  if (runtime.getClient(serverId) !== client || !supportsBotsKnowledge(serverId))
    throw new Error("BOT_KNOWLEDGE_RESULT_UNCERTAIN");
  return result;
}
/** COMPAT(botAccess, ADR-0360): computer-wide Bot connection settings. */
export async function requestBotAccess(serverId: string, request: BotAccessRequest) {
  const runtime = getHostRuntimeStore();
  const client = runtime.getClient(serverId);
  if (!client || !isHostRuntimeConnected(runtime.getSnapshot(serverId)))
    throw new Error("BOT_CONNECTIONS_UNAVAILABLE");
  const result = await client.botAccess(request);
  if (runtime.getClient(serverId) !== client) throw new Error("BOT_CONNECTIONS_UNKNOWN");
  return result;
}
/** COMPAT(botApprovalDefaults, ADR-0444): an older computer has no per-kind setting. */
export function supportsBotApprovalDefaults(serverId: string) {
  const features = getHostRuntimeStore().getClient(serverId)?.getLastServerInfoMessage()?.features;
  return features?.botApprovalDefaults === true;
}
export async function requestBotAskKinds(
  serverId: string,
  request: Extract<BotAccessRequest, { action: "access_read_kinds" | "access_set_kind" }>,
) {
  const runtime = getHostRuntimeStore();
  const client = runtime.getClient(serverId);
  if (!client || !isHostRuntimeConnected(runtime.getSnapshot(serverId)))
    throw new Error("BOT_CONNECTIONS_UNAVAILABLE");
  const result = await client.botAskKinds(request);
  if (runtime.getClient(serverId) !== client) throw new Error("BOT_CONNECTIONS_UNKNOWN");
  return result;
}
/** ADR-0349: the computer keeps memory from one connected app per Bot, and can seal a source. */
export function supportsBotsAppMemory(serverId: string) {
  const features = getHostRuntimeStore().getClient(serverId)?.getLastServerInfoMessage()?.features;
  return (
    supportsBotsConnections(serverId) &&
    features?.botMemorySource === true &&
    features.botConnectionsV2 === true
  );
}
export async function requestBotsAppMemory(serverId: string, request: BotMemorySourceRequest) {
  const runtime = getHostRuntimeStore();
  const client = runtime.getClient(serverId);
  if (!client || !supportsBotsAppMemory(serverId)) throw new Error("BOT_MEMORY_SOURCE_UNAVAILABLE");
  const result = await client.botMemorySource(request);
  if (runtime.getClient(serverId) !== client || !supportsBotsAppMemory(serverId))
    throw new Error("BOT_MEMORY_SOURCE_UNAVAILABLE");
  return result;
}
/** Reads the Bot's saved run schedule when the computer advertises Bot runtime support. */
export async function requestBotRunSchedule(
  serverId: string,
  botId: string,
): Promise<BotRunSchedule | null> {
  const runtime = getHostRuntimeStore();
  const client = runtime.getClient(serverId);
  if (!client || !supportsBotsRuntime(serverId) || typeof client.bots !== "function") return null;
  const result = await client.bots({ action: "run_schedule", botId });
  return result.type === "run_schedule" ? (result.saved?.runSchedule ?? null) : null;
}
export async function requestBotsConnections(serverId: string, request: BotConnectionsRequest) {
  const runtime = getHostRuntimeStore();
  const client = runtime.getClient(serverId);
  if (!client || !supportsBotsConnections(serverId)) throw new Error("BOT_CONNECTIONS_UNAVAILABLE");
  const result = await client.botConnections(request);
  if (runtime.getClient(serverId) !== client || !supportsBotsConnections(serverId))
    throw new Error("BOT_CONNECTIONS_UNKNOWN");
  return result;
}
