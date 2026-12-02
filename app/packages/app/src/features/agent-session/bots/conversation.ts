import { buildDotPrompt, type Dot, type DotChat, type Page, type BotsProvenance } from "./model";

interface ConversationClient {
  fetchAgent(input: { agentId: string; timeout: number }): Promise<{
    agent: { id?: string; workspaceId?: string | null; archivedAt?: unknown };
  } | null>;
}

export interface BotsComposerTarget {
  serverId: string;
  workspaceId: string;
  agentId: string;
  dotId: string;
  draftId?: string;
}
export function hasBotsComposerTarget(
  data: { dots: readonly Dot[]; chats: readonly DotChat[] },
  target: BotsComposerTarget,
): boolean {
  return (
    data.dots.some((dot) => dot.id === target.dotId) &&
    data.chats.some(
      (chat) =>
        (!target.draftId || chat.draftId === target.draftId) &&
        chat.dotId === target.dotId &&
        chat.serverId === target.serverId &&
        chat.workspaceId === target.workspaceId &&
        chat.agentId === target.agentId,
    )
  );
}

/** A presentation reference is retired with its saved specialist/chat link. */
export function hasBotsConversationReference(
  data: { dots: readonly Dot[]; chats: readonly DotChat[] },
  target: {
    dotId: string;
    draftId: string;
    serverId: string;
    workspaceId: string | null;
    target: { kind: "agent"; agentId: string } | { kind: "draft"; draftId: string } | null;
  },
): boolean {
  if (!data.dots.some((dot) => dot.id === target.dotId)) return false;
  const chat = data.chats.find(
    (entry) => entry.dotId === target.dotId && entry.draftId === target.draftId,
  );
  if (!chat) return false;
  return (
    target.target?.kind !== "agent" ||
    (chat.agentId === target.target.agentId &&
      chat.serverId === target.serverId &&
      chat.workspaceId === target.workspaceId)
  );
}

/** All context adapters share this exact-target checkpoint. It never sends or changes another draft. */
export async function stageBotsConversationContext(
  input: { target: BotsComposerTarget; text: string; marker?: string },
  ops: {
    isCurrent(): boolean;
    hasTarget(target: BotsComposerTarget): boolean;
    getClient(serverId: string): ConversationClient | null | undefined;
    isConnected(serverId: string): boolean;
    saveSong(): Promise<void>;
    hydrate(target: BotsComposerTarget): Promise<void>;
    readDraft(
      target: BotsComposerTarget,
    ): { text: string; attachments: readonly unknown[] } | undefined;
    writeText(target: BotsComposerTarget, text: string): void;
    flushDraft(): Promise<void>;
  },
): Promise<"staged" | "already-staged"> {
  const target = { ...input.target };
  const { text, marker } = input;
  if (!text.trim()) throw new Error("DOTS_CONTEXT_INVALID");
  const client = ops.getClient(target.serverId);
  const assertCurrent = () => {
    if (
      !ops.isCurrent() ||
      !ops.hasTarget(target) ||
      !client ||
      ops.getClient(target.serverId) !== client ||
      !ops.isConnected(target.serverId)
    )
      throw new Error("DOTS_CONTEXT_TARGET_CHANGED");
  };
  assertCurrent();
  await ops.saveSong();
  assertCurrent();
  await ops.hydrate(target);
  assertCurrent();
  const result = await client!.fetchAgent({ agentId: target.agentId, timeout: 10000 });
  assertCurrent();
  if (
    !result ||
    result.agent.workspaceId !== target.workspaceId ||
    (result.agent.id && result.agent.id !== target.agentId) ||
    result.agent.archivedAt
  )
    throw new Error("DOTS_CONTEXT_DENIED");
  const draft = ops.readDraft(target);
  const block = marker ? `${marker}\n${text}` : text;
  if (marker ? draft?.text.includes(marker) : draft?.text.includes(block)) {
    await ops.flushDraft();
    assertCurrent();
    return "already-staged";
  }
  ops.writeText(target, [draft?.text, block].filter(Boolean).join("\n\n"));
  await ops.flushDraft();
  assertCurrent();
  return "staged";
}
export interface DotConversationOperations {
  hasDraft(draftId: string): boolean;
  openDraft(draftId: string): void;
  getClient(serverId: string): ConversationClient | null | undefined;
  isConnected(serverId: string): boolean;
  isCurrent(): boolean;
  beforeNavigate?(): Promise<boolean>;
  navigate(input: {
    serverId: string;
    workspaceId: string;
    target: { kind: "agent"; agentId: string };
  }): void;
}

/** Validate the stored binding through the current host; never search for or replay a chat. */
export async function openDotConversation(chat: DotChat, ops: DotConversationOperations) {
  if (!ops.isCurrent()) return "stale";
  if (!chat.agentId || !chat.serverId || !chat.workspaceId) {
    if (!ops.hasDraft(chat.draftId)) return "unresolved";
    ops.openDraft(chat.draftId);
    return "opened";
  }
  const { serverId, workspaceId, agentId } = chat;
  try {
    const client = ops.getClient(serverId);
    if (!client || !ops.isConnected(serverId)) return "unavailable";
    const result = await client.fetchAgent({ agentId, timeout: 10000 });
    if (!ops.isCurrent()) return "stale";
    if (
      !result ||
      result.agent.workspaceId !== workspaceId ||
      ops.getClient(serverId) !== client ||
      !ops.isConnected(serverId)
    )
      return "unavailable";
    if (ops.beforeNavigate && !(await ops.beforeNavigate())) return "stale";
    if (!ops.isCurrent() || ops.getClient(serverId) !== client || !ops.isConnected(serverId))
      return "stale";
    ops.navigate({ serverId, workspaceId, target: { kind: "agent", agentId } });
    return "opened";
  } catch {
    return ops.isCurrent() ? "unavailable" : "stale";
  }
}

/** Current page context enters only the exact conversation's unsent composer, preserving its draft. */
export async function continueBotsPageConversation(
  input: { chat: DotChat; dot: Dot; page: Page; task: string },
  ops: DotConversationOperations & {
    saveSong(): Promise<void>;
    stage(input: { serverId: string; agentId: string; text: string }): Promise<void>;
  },
) {
  const { chat, dot, page, task } = input;
  if (chat.dotId !== dot.id || chat.pageId !== page.id) throw new Error("DOTS_PAGE_SCOPE_DENIED");
  if (!chat.serverId || !chat.agentId || !chat.workspaceId) return "unresolved";
  const text = buildDotPrompt(
    dot,
    task.trim() || "Continue working with this current page snapshot.",
    page,
  );
  await ops.saveSong();
  if (!ops.isCurrent()) return "stale";
  return openDotConversation(chat, {
    ...ops,
    beforeNavigate: async () => {
      if (!ops.isCurrent()) return false;
      await ops.stage({ serverId: chat.serverId!, agentId: chat.agentId!, text });
      return ops.isCurrent();
    },
  });
}

/** Resolve a source's workspace from its current authorized host response, never a title search. */
export async function openBotsSourceConversation(
  source: BotsProvenance,
  ops: DotConversationOperations,
) {
  if (!ops.isCurrent()) return "stale";
  const client = ops.getClient(source.serverId);
  if (!client || !ops.isConnected(source.serverId)) return "unavailable";
  try {
    const result = await client.fetchAgent({ agentId: source.agentId, timeout: 10000 });
    if (!ops.isCurrent()) return "stale";
    const workspaceId = result?.agent.workspaceId;
    if (
      !workspaceId ||
      (source.workspaceId && source.workspaceId !== workspaceId) ||
      ops.getClient(source.serverId) !== client ||
      !ops.isConnected(source.serverId)
    )
      return "unavailable";
    ops.navigate({
      serverId: source.serverId,
      workspaceId,
      target: { kind: "agent", agentId: source.agentId },
    });
    return "opened";
  } catch {
    return ops.isCurrent() ? "unavailable" : "stale";
  }
}
