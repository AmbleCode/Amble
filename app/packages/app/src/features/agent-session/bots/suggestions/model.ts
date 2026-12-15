// What a Bot suggests in its chat: memories and skill drafts waiting for the person's Save. Two
// stores feed one list (the Bots knowledge store and the skill-authoring store). Nothing here
// saves anything: Save, Edit and Dismiss each go through the existing owner action, and a failed
// action keeps the person's draft. No polling: the list is read on mount, focus, turn settle and
// after each action.
import type {
  BotKnowledgeRequest,
  BotKnowledgeResult,
  BotLearningProposal,
  BotResearchCapture,
} from "@getpaseo/protocol/bot-knowledge";

export type SuggestionKind = "memory" | "skill";
/** `placing`: a skill draft that was approved but still has no place to live. */
export type SuggestionStage = "pending" | "placing";

export interface BotSuggestion {
  key: string;
  store: "knowledge" | "authoring";
  /** The proposal id inside its own store. */
  id: string;
  kind: SuggestionKind;
  stage: SuggestionStage;
  title: string;
  /** Memory text or SKILL.md draft; for a skill-authoring suggestion, its short rationale. */
  content: string;
  digest: string;
  createdAt: number;
  /** Knowledge store: the chat that proposed it. */
  chatAgentId: string | null;
  captureIds: string[];
  /** Skill-authoring only. */
  authoring: {
    action: "create" | "patch" | "archive";
    skillName: string;
    scope: "project" | "user";
    projectId: string;
    rationale: string;
  } | null;
  proposal: BotLearningProposal | null;
}

/** The part of a skill-authoring summary the card needs (the `list_suggestions` rows). */
export interface AuthoringSuggestionRow {
  proposalId: string;
  action: "create" | "patch" | "archive";
  skillName: string;
  scope: "project" | "user";
  projectId: string;
  status: "pending" | "approved" | "rejected" | "stale";
  rationale: string;
  createdAt: number;
  proposedBy?: { agentId?: string | null } | null;
}

export interface AuthoringReview {
  digest: string;
  stale: boolean;
  scan: {
    status: "scanned" | "unscanned";
    requiresAcknowledgement: boolean;
    findings: Array<{ message: string; path?: string }>;
  };
  diff: { lines: Array<{ type: "add" | "del" | "ctx"; text: string }> };
  /** The whole proposed SKILL.md, when the host sends it. */
  afterContent?: string;
}

export interface SuggestionsPorts {
  knowledge(request: BotKnowledgeRequest): Promise<BotKnowledgeResult>;
  /** Edit and skill-authoring suggestions need a host that advertises `botSuggestions`. */
  suggestionsSupported: boolean;
  reviseKnowledge?(
    proposal: BotLearningProposal,
    edit: { title: string; content: string },
  ): Promise<BotLearningProposal>;
  authoring?: {
    list(): Promise<AuthoringSuggestionRow[]>;
    review(proposalId: string): Promise<AuthoringReview>;
    approve(input: {
      proposalId: string;
      reviewedDigest: string;
      acknowledgeScan?: boolean;
    }): Promise<void>;
    reject(proposalId: string): Promise<void>;
    revise(input: {
      proposalId: string;
      expectedDigest: string;
      content: string;
    }): Promise<{ digest: string }>;
  };
}

export interface SuggestionsTarget {
  agentId: string;
  dotId: string;
}

export interface SuggestionsState {
  items: BotSuggestion[];
  loaded: boolean;
  busy: boolean;
  /** A plain code from the last failed action; the draft the person typed is never dropped. */
  error: string | null;
  /** The reviewed skill-authoring suggestion that needs a look before Save. */
  review: { key: string; data: AuthoringReview; acknowledged: boolean } | null;
  /** Captures read for the "Show source" line. */
  captures: Record<string, BotResearchCapture>;
}

/** Newest first, from the knowledge store: pending, plus approved skill drafts with no place yet. */
export function knowledgeSuggestions(
  proposals: readonly BotLearningProposal[],
  target: SuggestionsTarget,
): BotSuggestion[] {
  return proposals
    .filter(
      (proposal) =>
        proposal.origin.dotId === target.dotId &&
        (proposal.decision === "pending" ||
          (proposal.decision === "approved" &&
            proposal.kind === "skill" &&
            !proposal.appliedSkill)),
    )
    .map<BotSuggestion>((proposal) => ({
      key: `knowledge:${proposal.id}`,
      store: "knowledge",
      id: proposal.id,
      kind: proposal.kind,
      stage: proposal.decision === "pending" ? "pending" : "placing",
      title: proposal.title,
      content: proposal.content,
      digest: proposal.digest,
      createdAt: proposal.origin.createdAt,
      chatAgentId: proposal.origin.agentId,
      captureIds: proposal.captureIds,
      authoring: null,
      proposal,
    }));
}

export function authoringSuggestions(
  rows: readonly AuthoringSuggestionRow[],
  target: SuggestionsTarget,
): BotSuggestion[] {
  return rows
    .filter((row) => row.status === "pending" && row.proposedBy?.agentId === target.agentId)
    .map<BotSuggestion>((row) => ({
      key: `authoring:${row.proposalId}`,
      store: "authoring",
      id: row.proposalId,
      kind: "skill",
      stage: "pending",
      title: row.skillName,
      content: row.rationale,
      digest: "",
      createdAt: row.createdAt,
      chatAgentId: target.agentId,
      captureIds: [],
      authoring: {
        action: row.action,
        skillName: row.skillName,
        scope: row.scope,
        projectId: row.projectId,
        rationale: row.rationale,
      },
      proposal: null,
    }));
}

export function mergeSuggestions(...lists: BotSuggestion[][]): BotSuggestion[] {
  return lists.flat().sort((a, b) => b.createdAt - a.createdAt);
}

/** The whole resulting SKILL.md from a review: the host's copy, else the diff's kept lines. */
export function reviewedContent(review: AuthoringReview): string {
  if (review.afterContent !== undefined) return review.afterContent;
  return review.diff.lines
    .filter((line) => line.type !== "del")
    .map((line) => line.text)
    .join("\n");
}

function errorCode(error: unknown): string {
  return error instanceof Error && /^[A-Z][A-Z0-9_]{5,}$/.test(error.message)
    ? error.message
    : "BOT_KNOWLEDGE_UNAVAILABLE";
}

export function createSuggestionsModel(
  target: SuggestionsTarget,
  ports: SuggestionsPorts,
  isCurrent: () => boolean = () => true,
) {
  let state: SuggestionsState = {
    items: [],
    loaded: false,
    busy: false,
    error: null,
    review: null,
    captures: {},
  };
  let active = true;
  let stamp = 0;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<SuggestionsState>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const live = (at: number) => active && at === stamp && isCurrent();
  const find = (key: string) => state.items.find((item) => item.key === key);

  const load = async (at: number) => {
    const snapshot = await ports.knowledge({ action: "snapshot", agentId: target.agentId });
    if (!live(at)) return;
    if (snapshot.type !== "snapshot") throw new Error("BOT_KNOWLEDGE_DENIED");
    const binding = snapshot.snapshot.binding;
    const mine =
      !binding || (binding.dotId === target.dotId && binding.agentId === target.agentId)
        ? knowledgeSuggestions(snapshot.snapshot.proposals, target)
        : [];
    let authoring: BotSuggestion[] = [];
    if (ports.suggestionsSupported && ports.authoring) {
      // A failed second store never hides the first; the skill-authoring review stays in Settings.
      authoring = await ports.authoring
        .list()
        .then((rows) => authoringSuggestions(rows, target))
        .catch(() => []);
      if (!live(at)) return;
    }
    const captures = [snapshot.snapshot.latestCapture, ...snapshot.snapshot.archive].flatMap(
      (capture) => (capture ? [capture] : []),
    );
    publish({
      items: mergeSuggestions(mine, authoring),
      loaded: true,
      captures: Object.fromEntries(captures.map((capture) => [capture.id, capture])),
    });
  };

  const run = async (work: (at: number) => Promise<void>): Promise<boolean> => {
    if (!active || state.busy || !isCurrent()) return false;
    const at = stamp;
    publish({ busy: true, error: null });
    try {
      await work(at);
      return live(at);
    } catch (error) {
      if (live(at)) publish({ error: errorCode(error) });
      return false;
    } finally {
      if (live(at)) publish({ busy: false });
    }
  };

  /** Re-read after an action; a stale or changed record reads the same way, the draft stays. */
  const reload = (at: number) => load(at).catch(() => undefined);

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** Mount, focus and turn settle. Errors stay silent: the card simply shows what it has. */
    async refresh() {
      if (!active || state.busy || !isCurrent()) return;
      const at = stamp;
      try {
        await load(at);
      } catch {
        // No new warning: an unavailable host just shows no card.
      }
    },
    /** Save. A memory is saved; a skill draft moves to choosing where it goes; scanned skills first show their scan. */
    save: (key: string) =>
      run(async (at) => {
        const item = find(key);
        if (!item || item.stage !== "pending") return;
        if (item.store === "knowledge" && item.proposal) {
          const result = await ports.knowledge({
            action: "decide_proposal",
            agentId: target.agentId,
            proposalId: item.id,
            expectedDigest: item.digest,
            decision: "approve",
          });
          if (result.type !== "proposal") throw new Error("BOT_KNOWLEDGE_DENIED");
          await reload(at);
          return;
        }
        const authoring = ports.authoring;
        if (!authoring) return;
        const review =
          state.review?.key === key ? state.review.data : await authoring.review(item.id);
        if (!live(at)) return;
        const acknowledged = state.review?.key === key ? state.review.acknowledged : false;
        if (review.stale) {
          publish({ review: { key, data: review, acknowledged: false } });
          return;
        }
        if (review.scan.requiresAcknowledgement && !acknowledged) {
          publish({ review: { key, data: review, acknowledged: false } });
          return;
        }
        await authoring.approve({
          proposalId: item.id,
          reviewedDigest: review.digest,
          ...(review.scan.requiresAcknowledgement ? { acknowledgeScan: true } : {}),
        });
        publish({ review: null });
        await reload(at);
      }),
    /** "Show change": the existing diff and scan findings, read without approving anything. */
    showReview: (key: string) =>
      run(async (at) => {
        const item = find(key);
        if (!item || item.store !== "authoring" || !ports.authoring) return;
        const data = await ports.authoring.review(item.id);
        if (live(at)) publish({ review: { key, data, acknowledged: false } });
      }),
    acknowledge(value: boolean) {
      if (state.review) publish({ review: { ...state.review, acknowledged: value } });
    },
    closeReview() {
      if (state.review) publish({ review: null });
    },
    dismiss: (key: string) =>
      run(async (at) => {
        const item = find(key);
        if (!item) return;
        if (item.store === "knowledge") {
          await ports.knowledge({
            action: "decide_proposal",
            agentId: target.agentId,
            proposalId: item.id,
            expectedDigest: item.digest,
            decision: "decline",
          });
        } else await ports.authoring?.reject(item.id);
        if (state.review?.key === key) publish({ review: null });
        await reload(at);
      }),
    /** The text the editor opens with. Reads a skill-authoring review once when it has to. */
    async editableContent(key: string): Promise<{ title: string; content: string } | null> {
      const item = find(key);
      if (!item || item.stage !== "pending") return null;
      if (item.store === "knowledge") return { title: item.title, content: item.content };
      if (!ports.authoring || item.authoring?.action === "archive") return null;
      try {
        const review = await ports.authoring.review(item.id);
        return { title: item.title, content: reviewedContent(review) };
      } catch {
        return null;
      }
    },
    /** Done in the editor: changes only the waiting suggestion. Nothing is saved. */
    revise: (key: string, edit: { title: string; content: string }) =>
      run(async (at) => {
        const item = find(key);
        if (!item || item.stage !== "pending" || !ports.suggestionsSupported) return;
        if (item.store === "knowledge" && item.proposal && ports.reviseKnowledge) {
          const revised = await ports.reviseKnowledge(item.proposal, edit);
          if (!live(at)) return;
          const [next] = knowledgeSuggestions([revised], target);
          if (next)
            publish({ items: state.items.map((entry) => (entry.key === key ? next : entry)) });
          return;
        }
        if (item.store === "authoring" && ports.authoring) {
          const current = await ports.authoring.review(item.id);
          await ports.authoring.revise({
            proposalId: item.id,
            expectedDigest: current.digest,
            content: edit.content,
          });
          if (state.review?.key === key) publish({ review: null });
          await reload(at);
        }
      }),
    /** Reads one capture's evidence for the "Show source" line. */
    async readCapture(captureId: string) {
      if (state.captures[captureId]) return;
      const result = await ports
        .knowledge({ action: "read_capture", agentId: target.agentId, captureId })
        .catch(() => null);
      if (result?.type === "capture" && active)
        publish({ captures: { ...state.captures, [captureId]: result.capture } });
    },
    clearError() {
      if (state.error) publish({ error: null });
    },
    setActive(value: boolean) {
      stamp++;
      active = value;
      publish({ busy: false });
    },
  };
}
export type SuggestionsModel = ReturnType<typeof createSuggestionsModel>;
