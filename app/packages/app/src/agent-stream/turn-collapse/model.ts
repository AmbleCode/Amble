// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { isProviderImageMessageId } from "@getpaseo/protocol/timeline-turn";
import {
  continuesProjectedTrigger,
  isTurnBoundary,
  isTurnTrigger,
  turnSource,
} from "../turn-membership";
import {
  getStreamItemMessageId,
  getAssistantReply,
  type AssistantMessageItem,
  type StreamItem,
  type ThoughtItem,
  type TimelinePosition,
  type ToolCallItem,
  type TurnSummaryItem,
} from "@/types/stream";
import { hasStandingCard } from "@/tool-calls/call-cards";
import { describeToolCall } from "@/tool-calls/detail-level/grouping";
import { summarizeToolCalls, type OverviewSummary } from "@/tool-calls/detail-level/overview/model";

/** The turn still running, and the ids of the calls the reader could have opened inside it. */
export interface LiveTurnInfo {
  hostId: string;
  callIds: readonly string[];
}

export interface TurnCollapse {
  tail: StreamItem[];
  /** Rows of expanded turns, which render inside the turn's indent rail. */
  nestedItemIds: ReadonlySet<string>;
  /** The host of the turn a folded message belongs to, for surfaces that must reveal it. */
  hostIdByFoldedMessageId: ReadonlyMap<string, string>;
  /** Mounted rows replaced by a closed turn's host, for preserving the reading position. */
  hostIdByHiddenRowId: ReadonlyMap<string, string>;
  /**
   * The summary rows by host. A mounted row renders again only when its item changes, so a fold
   * keeps the previous row object for a turn whose work and open state are unchanged.
   */
  summaryRowsByHostId: ReadonlyMap<string, TurnSummaryItem>;
  /** The latest turn while it is running. Its rows render flat and fold when it ends. */
  liveTurn: LiveTurnInfo | null;
}

export interface CollapseTurnsInput {
  tail: StreamItem[];
  /** The latest turn is still producing output, so it stays unfolded. */
  isLatestTurnOpen: boolean;
  expandedHostIds: ReadonlySet<string>;
  /** Turns that ended with a tool call or group open; they stay as they ran. */
  unfoldedHostIds: ReadonlySet<string>;
  /** The calls a tool-call group row stands for; undefined for a single call. */
  getGroupedCalls: (itemId: string) => readonly (ToolCallItem | ThoughtItem)[] | undefined;
  /** The previous fold of the same history, whose unchanged summary rows are reused. */
  previousSummaryRowsByHostId: ReadonlyMap<string, TurnSummaryItem>;
}

const EMPTY_IDS: ReadonlySet<string> = new Set();
const EMPTY_ROWS: ReadonlyMap<string, TurnSummaryItem> = new Map();
const EMPTY_HOSTS: ReadonlyMap<string, string> = new Map();

// Which earlier replies stay in the chat, measured in characters.
const SUBSTANTIVE_LENGTH = 400;
const SUBSTANTIVE_MULTIPARA_LENGTH = 250;
const PRE_TRIGGER_KEEP_LENGTH = 200;
const DOMINANCE_RATIO = 0.5;

const HEADING_LINE = /^#{1,6}[ \t]+\S/;
const CODE_FENCE_LINE = /^[ \t]*```/;
const LIST_ITEM_LINE = /^[ \t]*(?:[-*+]|\d+\.)[ \t]+\S/;
const TABLE_DIVIDER_CHARS = /^[ \t|:-]+$/;

interface ReplySpan {
  start: number;
  end: number;
  messageId: string;
  replyMessageId: string | undefined;
  text: string;
  length: number;
}

/** A kept reply or a steered trigger: folded work never crosses one. */
interface AnchorBoundary {
  start: number;
  end: number;
  boundaryId: string;
}

interface PreparedStretch {
  stretchStart: number;
  leadingVisible: StreamItem[];
  folded: StreamItem[];
  tools: OverviewSummary;
  anchor: AnchorBoundary;
  canFold: boolean;
}

function summarizeTurn(
  items: readonly StreamItem[],
  getGroupedCalls: CollapseTurnsInput["getGroupedCalls"],
): OverviewSummary {
  const calls: (ToolCallItem | ThoughtItem)[] = [];
  const countedSources = new Set<string>();
  for (const item of items) {
    if (staysVisibleWhenCollapsed(item)) continue;
    const source = item.kind === "plugin" ? item.source : item;
    if (!source || (source.kind !== "tool_call" && source.kind !== "thought")) continue;
    if (isTurnTrigger(source) || countedSources.has(source.id)) continue;
    // One source tool call can render as several plugin cards.
    countedSources.add(source.id);
    calls.push(...(getGroupedCalls(source.id) ?? [source]));
  }
  return summarizeToolCalls(calls);
}

function hasWork(tools: OverviewSummary): boolean {
  const { paseoActions, thoughtCount: _thoughtCount, ...counts } = tools;
  return Object.keys(paseoActions).length > 0 || Object.values(counts).some((count) => count > 0);
}

function hasSameWork(a: OverviewSummary, b: OverviewSummary): boolean {
  const { paseoActions: actionsA, ...countsA } = a;
  const { paseoActions: actionsB, ...countsB } = b;
  return hasSameCounts(countsA, countsB) && hasSameCounts(actionsA, actionsB);
}

function hasSamePosition(a: TimelinePosition | undefined, b: TimelinePosition | undefined) {
  return a === b || (a !== undefined && b !== undefined && a.epoch === b.epoch && a.seq === b.seq);
}

function hasSameCounts(a: Record<string, number>, b: Record<string, number>): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
}

function summaryRow(input: {
  key: string;
  anchor: StreamItem;
  turnId: string | undefined;
  expanded: boolean;
  tools: OverviewSummary;
  previous: TurnSummaryItem | undefined;
}): TurnSummaryItem {
  const { key, anchor, turnId, expanded, tools, previous } = input;
  const id = `turn-summary:${key}`;
  if (
    previous &&
    previous.id === id &&
    previous.expanded === expanded &&
    hasSameWork(previous.tools, tools) &&
    hasSamePosition(previous.timelineCursor, anchor.timelineCursor)
  ) {
    return previous;
  }
  return {
    kind: "turn_summary",
    id,
    // The row stands at its anchor's place in the timeline, so the reading position over it
    // still resolves to the turn's prompt (or the first row of a later stretch).
    ...(anchor.timelineCursor !== undefined ? { timelineCursor: anchor.timelineCursor } : {}),
    ...(turnId !== undefined ? { turnId } : {}),
    timestamp: anchor.timestamp,
    hostId: key,
    expanded,
    tools,
  };
}

function staysVisibleWhenCollapsed(item: StreamItem): boolean {
  // Amble: folding a turn must not take away a card the person has to see or answer.
  if (item.kind === "tool_call" && item.payload.source === "agent") {
    if (hasStandingCard(item.payload.data)) return true;
  }
  if (isTurnTrigger(item)) return true;
  const source = turnSource(item);
  if (source.kind === "compaction" || source.kind === "provider_switch") return true;
  if (source.kind === "notification") {
    return source.level === "error" || source.level === "warning";
  }
  return source.kind === "tool_call" && describeToolCall(source).detail.type === "plan";
}

function canHostSummary(item: StreamItem): boolean {
  return (
    item.kind === "user_message" ||
    item.kind === "tool_call" ||
    (item.kind === "plugin" && isTurnTrigger(item))
  );
}

/** A reply with text of its own: not blank, and not the row that only shows a tool's image. */
function getRealAssistantReply(item: StreamItem): AssistantMessageItem | null {
  const reply = getAssistantReply(item);
  if (!reply) return null;
  if (reply.text.trim().length === 0) return null;
  if (isProviderImageMessageId(reply.messageId) || isProviderImageMessageId(reply.id)) {
    return null;
  }
  return reply;
}

function collectReplySpans(tail: readonly StreamItem[], start: number, end: number): ReplySpan[] {
  const spans: ReplySpan[] = [];
  for (let index = start; index < end; ) {
    const reply = getRealAssistantReply(tail[index]!);
    if (!reply) {
      index += 1;
      continue;
    }
    const messageId = getStreamItemMessageId(tail[index]!);
    const spanStart = index;
    index += 1;
    // A transformer can split one reply into several contiguous cards; keep the whole reply intact.
    while (index < end) {
      const next = tail[index]!;
      if (!getRealAssistantReply(next) || getStreamItemMessageId(next) !== messageId) break;
      index += 1;
    }
    const trimmed = reply.text.trim();
    spans.push({
      start: spanStart,
      end: index,
      messageId,
      replyMessageId: reply.messageId,
      text: trimmed,
      length: trimmed.length,
    });
  }
  return spans;
}

function isTableDividerLine(trimmedLine: string): boolean {
  return (
    trimmedLine.includes("|") && trimmedLine.includes("-") && TABLE_DIVIDER_CHARS.test(trimmedLine)
  );
}

function isSubstantiveReply(trimmedText: string): boolean {
  if (trimmedText.length >= SUBSTANTIVE_LENGTH) return true;
  let paragraphs = 0;
  let inParagraph = false;
  let listItems = 0;
  for (const line of trimmedText.split(/\r?\n/)) {
    const trimmedLine = line.trim();
    if (trimmedLine.length === 0) {
      inParagraph = false;
      continue;
    }
    if (!inParagraph) {
      paragraphs += 1;
      inParagraph = true;
    }
    if (HEADING_LINE.test(line) || CODE_FENCE_LINE.test(line) || isTableDividerLine(trimmedLine)) {
      return true;
    }
    if (LIST_ITEM_LINE.test(line)) {
      listItems += 1;
      if (listItems >= 2) return true;
    }
  }
  return trimmedText.length >= SUBSTANTIVE_MULTIPARA_LENGTH && paragraphs >= 2;
}

function findNextSteeredTriggerIndex(
  tail: readonly StreamItem[],
  fromIndex: number,
  endIndex: number,
): number | undefined {
  for (let index = fromIndex; index < endIndex; index += 1) {
    if (isTurnTrigger(tail[index]!)) return index;
  }
  return undefined;
}

function hasToolWorkInSlice(
  tail: readonly StreamItem[],
  start: number,
  end: number,
  getGroupedCalls: CollapseTurnsInput["getGroupedCalls"],
): boolean {
  if (end <= start) return false;
  return hasWork(summarizeTurn(tail.slice(start, end), getGroupedCalls));
}

/**
 * The last reply always stays. An earlier one stays when it is substantive and no much longer
 * reply follows it, or when no tool work separates it from a reply it is not shorter than.
 */
function selectKeptReplySpans(input: {
  tail: readonly StreamItem[];
  spans: readonly ReplySpan[];
  getGroupedCalls: CollapseTurnsInput["getGroupedCalls"];
}): ReplySpan[] {
  const { tail, spans, getGroupedCalls } = input;
  if (spans.length <= 1) return [...spans];
  const lastSpan = spans[spans.length - 1]!;
  const keptReversed: ReplySpan[] = [lastSpan];
  const keptReplyMessageIds = new Set<string>();
  if (lastSpan.replyMessageId !== undefined) {
    keptReplyMessageIds.add(lastSpan.replyMessageId);
  }
  let sameEventLaterMax = lastSpan.length;

  for (let index = spans.length - 2; index >= 0; index -= 1) {
    const span = spans[index]!;
    const nextSpan = spans[index + 1]!;
    const triggerIndex = findNextSteeredTriggerIndex(tail, span.end, nextSpan.start);
    if (triggerIndex !== undefined) {
      sameEventLaterMax = 0;
    }
    const isContinuedKeptMessage =
      span.replyMessageId !== undefined && keptReplyMessageIds.has(span.replyMessageId);
    const hasToolsBeforeNext = hasToolWorkInSlice(
      tail,
      span.end,
      triggerIndex ?? nextSpan.start,
      getGroupedCalls,
    );
    const keepAsSubstantive =
      isSubstantiveReply(span.text) && span.length >= sameEventLaterMax * DOMINANCE_RATIO;
    const keepUninterrupted =
      !hasToolsBeforeNext &&
      (sameEventLaterMax === 0
        ? span.length >= PRE_TRIGGER_KEEP_LENGTH
        : span.length >= sameEventLaterMax);
    if (isContinuedKeptMessage || keepAsSubstantive || keepUninterrupted) {
      keptReversed.push(span);
      if (span.replyMessageId !== undefined) {
        keptReplyMessageIds.add(span.replyMessageId);
      }
    }
    sameEventLaterMax = Math.max(sameEventLaterMax, span.length);
  }
  return keptReversed.toReversed();
}

function collectAnchorBoundaries(
  tail: readonly StreamItem[],
  runStart: number,
  keptSpans: readonly ReplySpan[],
): AnchorBoundary[] {
  const anchors: AnchorBoundary[] = [];
  let cursor = runStart;
  for (const replySpan of keptSpans) {
    for (let index = cursor; index < replySpan.start; ) {
      const item = tail[index]!;
      if (!isTurnTrigger(item)) {
        index += 1;
        continue;
      }
      const triggerStart = index;
      index += 1;
      while (index < replySpan.start && continuesProjectedTrigger(tail[index - 1]!, tail[index]!)) {
        index += 1;
      }
      anchors.push({
        start: triggerStart,
        end: index,
        boundaryId: getStreamItemMessageId(item),
      });
    }
    anchors.push({
      start: replySpan.start,
      end: replySpan.end,
      boundaryId: replySpan.messageId,
    });
    cursor = replySpan.end;
  }
  return anchors;
}

function prepareStretches(input: {
  tail: readonly StreamItem[];
  runStart: number;
  keptSpans: readonly ReplySpan[];
  getGroupedCalls: CollapseTurnsInput["getGroupedCalls"];
}): PreparedStretch[] {
  const { tail, runStart, keptSpans, getGroupedCalls } = input;
  let stretchStart = runStart;
  return collectAnchorBoundaries(tail, runStart, keptSpans).map((anchor) => {
    let foldStart = stretchStart;
    while (foldStart < anchor.start && staysVisibleWhenCollapsed(tail[foldStart]!)) {
      foldStart += 1;
    }
    const leadingVisible = tail.slice(stretchStart, foldStart);
    const folded = tail.slice(foldStart, anchor.start);
    const tools = summarizeTurn(folded, getGroupedCalls);
    const stretch: PreparedStretch = {
      stretchStart,
      leadingVisible,
      folded,
      tools,
      anchor,
      // A stretch with no real tool call stays as it ran.
      canFold: hasWork(tools),
    };
    stretchStart = anchor.end;
    return stretch;
  });
}

function collectCallIds(
  items: readonly StreamItem[],
  getGroupedCalls: CollapseTurnsInput["getGroupedCalls"],
): string[] {
  const ids = new Set<string>();
  for (const item of items) {
    if (item.kind !== "tool_call" && item.kind !== "thought") continue;
    if (isTurnTrigger(item)) continue;
    ids.add(item.id);
    for (const call of getGroupedCalls(item.id) ?? []) ids.add(call.id);
  }
  return [...ids];
}

/**
 * Folds each finished turn's tool work behind summary rows under its user message. The last
 * reply stays in the chat, and so do earlier replies worth reading; work folds in place in the
 * stretch before each of them and never crosses a steered trigger. A turn folds only once it is
 * complete and its user message is loaded. Reasoning is revealed only when the turn opens. The
 * running turn is not folded; it reports the calls inside it so the view can leave it as it ran
 * when the reader had one open.
 */
export function collapseTurns(input: CollapseTurnsInput): TurnCollapse {
  const { tail } = input;
  const output: StreamItem[] = [];
  const summaryRowsByHostId = new Map<string, TurnSummaryItem>();
  const nestedItemIds = new Set<string>();
  const hostIdByFoldedMessageId = new Map<string, string>();
  const hostIdByHiddenRowId = new Map<string, string>();
  let liveTurn: LiveTurnInfo | null = null;

  let runStart = 0;
  const emitStretch = (stretch: PreparedStretch, host: StreamItem, isLastFold: boolean) => {
    const { stretchStart, leadingVisible, folded, tools, anchor, canFold } = stretch;
    const boundaryItems = tail.slice(anchor.start, anchor.end);
    if (!canFold) {
      output.push(...leadingVisible, ...folded, ...boundaryItems);
      return;
    }
    const isAttachedToHost = stretchStart === runStart && leadingVisible.length === 0;
    // The last summary of a turn keeps the host's ID, so it stays open as replies are added.
    const key = isLastFold ? host.id : `${host.id}:${anchor.boundaryId}`;
    const summaryAnchor = isAttachedToHost ? host : folded[0]!;
    const expanded = input.expandedHostIds.has(key);
    const summary = summaryRow({
      key,
      anchor: summaryAnchor,
      turnId: summaryAnchor.turnId,
      expanded,
      tools,
      previous: input.previousSummaryRowsByHostId.get(key),
    });
    summaryRowsByHostId.set(key, summary);
    const revealed = expanded
      ? folded.flatMap<StreamItem>((item) =>
          item.kind === "tool_call" || item.kind === "thought"
            ? [...(input.getGroupedCalls(item.id) ?? [item])]
            : [item],
        )
      : folded;
    for (const item of revealed) {
      if (staysVisibleWhenCollapsed(item)) continue;
      hostIdByFoldedMessageId.set(getStreamItemMessageId(item), key);
      if (expanded) nestedItemIds.add(item.id);
      else hostIdByHiddenRowId.set(item.id, isAttachedToHost ? host.id : summary.id);
    }
    output.push(
      ...leadingVisible,
      summary,
      ...(expanded ? revealed : folded.filter((item) => staysVisibleWhenCollapsed(item))),
      ...boundaryItems,
    );
  };
  const flushRun = (runEnd: number) => {
    const host = tail[runStart - 1];
    const isClosed = runEnd < tail.length || !input.isLatestTurnOpen;
    const hasHost = host && canHostSummary(host);
    if (hasHost && !isClosed) {
      liveTurn = {
        hostId: host.id,
        callIds: collectCallIds(tail.slice(runStart, runEnd), input.getGroupedCalls),
      };
    }
    if (!hasHost || !isClosed || input.unfoldedHostIds.has(host.id)) {
      output.push(...tail.slice(runStart, runEnd));
      return;
    }
    const keptSpans = selectKeptReplySpans({
      tail,
      spans: collectReplySpans(tail, runStart, runEnd),
      getGroupedCalls: input.getGroupedCalls,
    });
    if (keptSpans.length === 0) {
      output.push(...tail.slice(runStart, runEnd));
      return;
    }
    const stretches = prepareStretches({
      tail,
      runStart,
      keptSpans,
      getGroupedCalls: input.getGroupedCalls,
    });
    const lastFold = stretches.findLast((stretch) => stretch.canFold);
    for (const stretch of stretches) emitStretch(stretch, host, stretch === lastFold);
    output.push(...tail.slice(stretches.at(-1)!.anchor.end, runEnd));
  };

  for (let index = 0; index < tail.length; index += 1) {
    const item = tail[index]!;
    const previous = tail[index - 1] ?? null;
    if (index === runStart && previous && continuesProjectedTrigger(previous, item)) {
      output.push(item);
      runStart = index + 1;
      continue;
    }
    if (!(index === 0 && isTurnTrigger(item)) && !isTurnBoundary(previous, item)) continue;
    flushRun(index);
    output.push(item);
    runStart = index + 1;
  }
  flushRun(tail.length);

  if (summaryRowsByHostId.size === 0) {
    return {
      tail,
      nestedItemIds: EMPTY_IDS,
      hostIdByFoldedMessageId: EMPTY_HOSTS,
      hostIdByHiddenRowId: EMPTY_HOSTS,
      summaryRowsByHostId: EMPTY_ROWS,
      liveTurn,
    };
  }
  return {
    tail: output,
    nestedItemIds,
    hostIdByFoldedMessageId,
    hostIdByHiddenRowId,
    summaryRowsByHostId,
    liveTurn,
  };
}
