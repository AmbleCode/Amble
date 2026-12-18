import { BotPagesResultSchema } from "@getpaseo/protocol/bot-pages";
import { BotKnowledgeResultSchema } from "@getpaseo/protocol/bot-knowledge";
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import type { DotsData } from "../model";
export interface BotsTimelineContext {
  serverId: string;
  agentId: string;
  workspaceId: string;
}
const pageTools = new Set([
  "create_space_page",
  "edit_space_page",
  "read_space_page",
  "review_space_page",
  "get_space_page_review",
]);
export const isBotsCheckInOfferTool = (name: string) =>
  (name.split(/__|[.:/]/).pop() ?? name) === "offer_check_in";
export const botsToolLeaf = (name: string) => name.split(/__|[.:/]/).pop() ?? name;
export const isBotsPageTimelineTool = (name: string) => pageTools.has(botsToolLeaf(name));
/** A Bot's own reviewed-learning proposal, under the call that made it. */
const learningProposalTools = new Set(["propose_bot_learning", "propose_song_learning"]);
export const isBotsLearningProposalTool = (name: string) =>
  learningProposalTools.has(botsToolLeaf(name));
export function botsLearningProposal(name: string, status: string, detail?: ToolCallDetail) {
  if (!isBotsLearningProposalTool(name) || status !== "completed" || detail?.type !== "unknown")
    return null;
  const parsed = BotKnowledgeResultSchema.safeParse(unwrapBotsToolResult(detail.output));
  if (!parsed.success || parsed.data.type !== "proposal") return null;
  return parsed.data.proposal;
}
export function unwrapBotsToolResult(value: unknown): unknown {
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== "object") return null;
  const data = value as Record<string, unknown>;
  if (data.structuredContent) return data.structuredContent;
  if (Array.isArray(data.content) && data.content.length === 1)
    return unwrapBotsToolResult(data.content[0]?.text);
  return value;
}
export function botsSavedPageResult(name: string, detail?: ToolCallDetail) {
  if (!isBotsPageTimelineTool(name) || detail?.type !== "unknown") return null;
  const parsed = BotPagesResultSchema.safeParse(unwrapBotsToolResult(detail.output));
  if (!parsed.success) return null;
  const result = parsed.data;
  if (result.type === "page")
    return {
      pageId: result.page.id,
      spaceId: result.page.spaceId,
      revision: result.page.revision,
      title: result.page.title,
      deleted: false,
    };
  if (result.type === "receipt")
    return {
      pageId: result.receipt.pageId,
      spaceId: result.receipt.spaceId,
      revision: result.receipt.revision,
      title: "",
      deleted: result.receipt.deleted,
    };
  if (
    result.type === "review" &&
    result.review.decision === "approved" &&
    result.review.pageId &&
    result.review.savedRevision
  )
    return {
      pageId: result.review.pageId,
      spaceId: result.review.draft.spaceId,
      revision: result.review.savedRevision,
      title: result.review.draft.title,
      deleted: result.review.deleted,
    };
  return null;
}
export function botsTimelineChat(data: DotsData, context: BotsTimelineContext) {
  return (
    data.chats.find(
      (chat) =>
        chat.serverId === context.serverId &&
        chat.agentId === context.agentId &&
        chat.workspaceId === context.workspaceId &&
        data.dots.some((dot) => dot.id === chat.dotId),
    ) ?? null
  );
}
export function botsTimelineComputerRoute(
  data: DotsData,
  context: BotsTimelineContext,
): string | null {
  const chat = botsTimelineChat(data, context);
  const binding = data.dots.find((dot) => dot.id === chat?.dotId)?.computerBinding;
  if (
    !chat ||
    !binding?.source ||
    binding.serverId !== context.serverId ||
    binding.workspaceId !== context.workspaceId
  )
    return null;
  return `/dots?specialist=${encodeURIComponent(chat.dotId)}&panel=computer&conversation=${encodeURIComponent(chat.draftId)}`;
}
