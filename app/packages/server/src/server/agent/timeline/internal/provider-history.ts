// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ProjectedTimelineRow } from "../../timeline-projection.js";
import type { TimelineEntry, TimelinePrompt } from "./backend.js";

export type ProviderHistoryPlan =
  | { kind: "unchanged" }
  | {
      kind: "check_reply";
      promptSeq: number;
      reply: TimelineEntry;
      continuation?: TimelineEntry[];
      previous?: { promptSeq: number; reply: TimelineEntry };
    }
  | { kind: "append"; entries: TimelineEntry[] }
  | { kind: "diverged"; reason: string };

interface Prompt {
  id: string | undefined;
  text: string;
}

interface ProviderPrompt extends Prompt {
  start: number;
  clientMessageId?: string;
}

/**
 * The provider's prompts must start with Amble's acknowledged prompts
 * in order, with matching IDs and text. Live output and replay may represent the same turn
 * differently, so neither decides whether an existing turn matches.
 */
export function planProviderHistory(input: {
  rows: readonly ProjectedTimelineRow[];
  prompts: readonly TimelinePrompt[];
  provider: readonly TimelineEntry[];
  activeSegmentStartSeq?: number;
}): ProviderHistoryPlan {
  const segmentStart = input.activeSegmentStartSeq ?? 0;
  const segmentRows =
    segmentStart > 0 ? input.rows.filter((row) => row.seqStart > segmentStart) : input.rows;
  const segmentPrompts =
    segmentStart > 0
      ? input.prompts.filter((prompt) => prompt.seqStart > segmentStart)
      : input.prompts;
  const owned = ownedPrompts(segmentRows, segmentPrompts);
  const lastPromptRow = segmentRows.findLast((row) => row.item.type === "user_message");
  const provider = providerPrompts(input.provider);
  if ([...owned.prompts, ...provider].some((prompt) => prompt.id === undefined)) {
    return { kind: "diverged", reason: "A prompt has no provider id" };
  }
  if (owned.prompts.length > provider.length) {
    return { kind: "diverged", reason: "The provider history is missing turns Amble shows" };
  }
  // Adjacent prompts from one bundled batch share a provider ID across distinct `clientMessageId`s.
  if (
    provider.some(
      (prompt, index) =>
        index > 0 &&
        prompt.id === provider[index - 1].id &&
        prompt.clientMessageId === provider[index - 1].clientMessageId,
    )
  ) {
    return { kind: "diverged", reason: "The provider history has two prompts with one id" };
  }
  if (owned.prompts.some((prompt, index) => !samePrompt(prompt, provider[index]))) {
    return { kind: "diverged", reason: "The provider history has different prompts" };
  }

  const next = provider[owned.prompts.length];
  if (!next) {
    if (owned.trailingUndeliveredPrompt) return { kind: "unchanged" };
    return planMatchedTail(segmentRows, segmentPrompts, provider, input.provider);
  }
  if (owned.trailingUndeliveredPrompt) {
    return { kind: "diverged", reason: "A prompt the provider did not receive is last" };
  }
  const continuation = input.provider.slice(next.start);
  // A separate client may already have completed one more turn. Check the local
  // tail before appending it, while the missing answer is still append-only.
  if (
    next === provider.at(-1) &&
    continuation[0].provider === "codex" &&
    (continuation.length === 1 ||
      (continuation.length === 2 &&
        continuation[1].provider === "codex" &&
        continuation[1].item.type === "assistant_message"))
  ) {
    const prior = planFinalReply(lastPromptRow, provider, input.provider, next);
    if (prior.kind === "check_reply" && !owned.prompts.some((prompt) => prompt.id === next.id)) {
      return { ...prior, continuation };
    }
  }
  return { kind: "append", entries: continuation };
}

// A later answer can hide that the Codex reply before it never arrived. Offer that reply too, when
// the last two prompts sit next to each other and both were delivered.
function planMatchedTail(
  rows: readonly ProjectedTimelineRow[],
  owned: readonly TimelinePrompt[],
  prompts: readonly ProviderPrompt[],
  entries: readonly TimelineEntry[],
): ProviderHistoryPlan {
  const promptRows = rows.filter((row) => row.item.type === "user_message");
  const last = promptRows.at(-1);
  const plan = planFinalReply(last, prompts, entries);
  const prior = promptRows.at(-2);
  const priorPrompt = prior && owned.find((prompt) => prompt.seqStart === prior.seqStart);
  if (
    plan.kind !== "check_reply" ||
    !prior ||
    prior.provider !== "codex" ||
    last?.provider !== "codex" ||
    last.seqStart - prior.seqStart > 2 ||
    !priorPrompt ||
    isUndeliveredPrompt(priorPrompt) ||
    !prompts.at(-2)?.id?.trim() ||
    !prompts.at(-1)?.id?.trim() ||
    entries.slice(-4).some((entry) => entry.provider !== "codex" || entry.rejected)
  ) {
    return plan;
  }
  const previous = planFinalReply(prior, prompts, entries, prompts.at(-1));
  return previous.kind === "check_reply"
    ? { ...plan, previous: { promptSeq: previous.promptSeq, reply: previous.reply } }
    : plan;
}

function isUndeliveredPrompt(prompt: TimelinePrompt): boolean {
  return prompt.submitted && !prompt.providerMessageId;
}

// Only a single, unambiguous reply to the final prompt can be restored append-only.
function planFinalReply(
  row: ProjectedTimelineRow | undefined,
  prompts: readonly ProviderPrompt[],
  entries: readonly TimelineEntry[],
  next?: ProviderPrompt,
): ProviderHistoryPlan {
  const end = next?.start ?? entries.length;
  const last = prompts.at(next ? -2 : -1);
  const reply = entries[end - 1];
  if (
    row &&
    !row.rejected &&
    (row.provider === undefined || row.provider === "codex") &&
    last &&
    last.start === end - 2 &&
    (entries[last.start].provider === undefined || entries[last.start].provider === "codex") &&
    reply?.provider === "codex" &&
    reply.item.type === "assistant_message" &&
    (next || reply.item.messageId) &&
    reply.item.text.trim() &&
    !prompts.some((prompt) => prompt !== last && prompt.id === last.id)
  ) {
    return { kind: "check_reply", promptSeq: row.seqStart, reply };
  }
  return { kind: "unchanged" };
}

function ownedPrompts(
  rows: readonly ProjectedTimelineRow[],
  prompts: readonly TimelinePrompt[],
): { prompts: Prompt[]; trailingUndeliveredPrompt: boolean } {
  const promptsBySeq = new Map(prompts.map((prompt) => [prompt.seqStart, prompt]));
  const acknowledged: Prompt[] = [];
  let trailingUndeliveredPrompt = false;
  for (const row of rows) {
    if (row.item.type !== "user_message") continue;
    const prompt = promptsBySeq.get(row.seqStart);
    if (!prompt) continue;
    trailingUndeliveredPrompt = isUndeliveredPrompt(prompt);
    if (!trailingUndeliveredPrompt) {
      acknowledged.push({
        id: prompt.providerMessageId ?? prompt.messageId,
        text: row.providerPromptText ?? row.item.text,
      });
    }
  }
  return { prompts: acknowledged, trailingUndeliveredPrompt };
}

function providerPrompts(entries: readonly TimelineEntry[]): ProviderPrompt[] {
  const prompts: ProviderPrompt[] = [];
  entries.forEach((entry, start) => {
    const { item } = entry;
    if (item.type !== "user_message") return;
    const prompt: ProviderPrompt = {
      id: entry.providerMessageId ?? item.messageId,
      // Compare what the provider received, as owned prompts do.
      text: entry.providerPromptText ?? item.text,
      start,
      clientMessageId: item.clientMessageId,
    };
    const previous = prompts.at(-1);
    // Some providers replay a prompt twice. Reusing an ID for different text (or a second
    // bundled row with its own clientMessageId) is kept distinct so validation can judge it.
    if (
      previous &&
      prompt.id !== undefined &&
      prompt.clientMessageId === previous.clientMessageId &&
      samePrompt(prompt, previous)
    ) {
      return;
    }
    prompts.push(prompt);
  });
  return prompts;
}

function samePrompt(a: Prompt, b: Prompt): boolean {
  return a.id === b.id && a.text === b.text;
}
