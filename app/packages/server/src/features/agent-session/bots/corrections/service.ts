import { randomUUID } from "node:crypto";
import {
  BOT_CORRECTION_RULE_MAX,
  BotCorrectionsRequestSchema,
  type BotCorrectionRule,
  type BotCorrectionsResult,
} from "@getpaseo/protocol/bot-corrections";
import type { ContentScanner } from "../../../agent-learning/skill-authoring/index.js";
import {
  ToollessModelError,
  type ChatModel,
  type ToollessCall,
} from "../../../agent-learning/skill-compare/index.js";
import { hasCredential } from "../knowledge/learning-guards.js";
import {
  isGeneralRule,
  JUDGE_SYSTEM,
  judgeInput,
  MESSAGE_MAX,
  parseJudgement,
  type CorrectionVerdict,
} from "./judge.js";
import {
  CorrectionsStateSchema,
  emptyCorrectionsState,
  type CorrectionItem,
  type CorrectionsPersistence,
  type CorrectionsState,
} from "./store.js";

export const DAILY_CHECK_CAP = 40;
const QUEUE_CAP = 5;
const RULES_PER_BOT = 20;
const PENDING_PER_BOT = 5;
const NOTES_PER_BOT = 40;
const TIMEOUT_MS = 30_000;

export type BotCorrectionsErrorCode =
  | "BOT_CORRECTIONS_DENIED"
  | "BOT_CORRECTIONS_INVALID"
  | "BOT_CORRECTIONS_CHANGED"
  | "BOT_CORRECTIONS_LIMIT"
  | "BOT_CORRECTIONS_UNAVAILABLE";

export class BotCorrectionsError extends Error {
  constructor(readonly code: BotCorrectionsErrorCode) {
    super(code);
    this.name = "BotCorrectionsError";
  }
}

export interface OwnerMessage {
  agentId: string;
  dotId: string;
  /** Exactly what the owner sent. The only text ever quoted as evidence. */
  text: string;
}

export interface BotCorrectionsPorts {
  persistence: CorrectionsPersistence;
  /** The Bot's reply that this message answers; null when it has not replied yet. */
  lastReply(agentId: string, message: string): Promise<string | null>;
  chatModel(agentId: string): Promise<ChatModel | null>;
  /** Throws while new model work is stopped or the Bot is paused. */
  assertRunning(agentId: string): Promise<void>;
  call: ToollessCall;
  scanner: ContentScanner;
  diagnostic(code: string): void;
  now?(): number;
  newId?(): string;
}

const publicRule = ({ kind: _kind, status: _status, ...rule }: CorrectionItem): BotCorrectionRule =>
  rule;

export function createBotCorrections(ports: BotCorrectionsPorts) {
  const now = ports.now ?? Date.now;
  const newId = ports.newId ?? randomUUID;
  let cache: CorrectionsState | null = null;
  let writes: Promise<unknown> = Promise.resolve();
  let checks: Promise<unknown> = Promise.resolve();
  let queued = 0;
  const problems = new Map<string, "model" | "failed">();

  async function load(): Promise<CorrectionsState> {
    if (cache) return cache;
    const raw = await ports.persistence.load();
    // A damaged file is an error, never silently reset.
    const read = raw === null ? emptyCorrectionsState() : CorrectionsStateSchema.parse(raw);
    // Another read may have finished, and been written to, while this one waited.
    cache ??= read;
    return cache;
  }

  /** One writer: `change` sees the latest state and the file is replaced before it is kept. */
  function update<T>(change: (state: CorrectionsState) => T): Promise<T> {
    const next = writes.then(async () => {
      const draft = structuredClone(await load());
      const result = change(draft);
      await ports.persistence.save(CorrectionsStateSchema.parse(draft));
      cache = draft;
      return result;
    });
    writes = next.catch(() => undefined);
    return next;
  }

  function view(state: CorrectionsState, dotId: string): BotCorrectionsResult {
    const own = state.items.filter((item) => item.dotId === dotId);
    return {
      enabled: state.enabled.includes(dotId),
      problem: state.enabled.includes(dotId) ? (problems.get(dotId) ?? null) : null,
      suggestions: own.filter((item) => item.status === "pending").map(publicRule),
      rules: own.filter((item) => item.status === "approved").map(publicRule),
    };
  }

  async function safeRule(rule: string): Promise<boolean> {
    if (rule.length > BOT_CORRECTION_RULE_MAX || !isGeneralRule(rule) || hasCredential(rule))
      return false;
    return (await ports.scanner(rule)).severity === "none";
  }

  /** Records one correction: a note the first time, a suggestion when the same kind repeats. */
  async function record(
    message: OwnerMessage,
    verdict: Extract<CorrectionVerdict, { correction: true }>,
  ): Promise<void> {
    const quote = message.text.trim().slice(0, 400);
    const at = now();
    const ruleOk = await safeRule(verdict.rule);
    await update((state) => {
      if (!state.enabled.includes(message.dotId)) return;
      const own = (row: { id: string; dotId: string }) =>
        row.dotId === message.dotId && row.id === verdict.sameAs;
      const item = state.items.find(own);
      if (item) {
        // A decided kind stays decided; a waiting one gains the new words.
        if (item.status !== "pending" || item.evidence.some((row) => row.quote === quote)) return;
        item.evidence = [...item.evidence, { quote, at }].slice(-4);
        item.revision += 1;
        return;
      }
      const note = state.notes.find(own);
      // The same words sent twice are one correction, not two.
      if (note && note.quote !== quote) {
        const pending = state.items.filter(
          (row) => row.dotId === message.dotId && row.status === "pending",
        );
        if (!ruleOk || pending.length >= PENDING_PER_BOT) return;
        state.notes = state.notes.filter((row) => row.id !== note.id);
        state.items = [
          ...state.items.slice(-399),
          {
            id: note.id,
            dotId: message.dotId,
            kind: note.kind,
            status: "pending",
            rule: verdict.rule,
            evidence: [
              { quote: note.quote, at: note.at },
              { quote, at },
            ],
            revision: 0,
            createdAt: at,
          },
        ];
        return;
      }
      if (note) return;
      const notes = state.notes.filter((row) => row.dotId === message.dotId);
      if (notes.length >= NOTES_PER_BOT)
        state.notes = state.notes.filter((row) => row.id !== notes[0]!.id);
      state.notes = [
        ...state.notes.slice(-399),
        { id: newId(), dotId: message.dotId, kind: verdict.kind, quote, at },
      ];
    });
  }

  async function check(message: OwnerMessage, reply: string): Promise<void> {
    if (!(await load()).enabled.includes(message.dotId)) return;
    await ports.assertRunning(message.agentId);
    const model = await ports.chatModel(message.agentId);
    if (!model) return;
    const day = new Date(now()).toISOString().slice(0, 10);
    const admitted = await update((state) => {
      if (state.checks.day !== day) state.checks = { day, count: 0 };
      if (state.checks.count >= DAILY_CHECK_CAP) return false;
      state.checks.count += 1;
      return true;
    });
    if (!admitted) return;
    const state = await load();
    const known = [...state.items, ...state.notes]
      .filter((row) => row.dotId === message.dotId)
      .map(({ id, kind }) => ({ id, kind }));
    const result = await ports.call({
      model,
      system: JUDGE_SYSTEM,
      user: judgeInput({ reply, message: message.text, known }),
      timeoutMs: TIMEOUT_MS,
    });
    const verdict = parseJudgement(result.text);
    problems.delete(message.dotId);
    if (verdict.correction) await record(message, verdict);
  }

  return {
    /**
     * Called for each message the owner sends a Bot. Reads nothing unless that Bot's switch is on,
     * never delays the turn and never throws.
     */
    async observeOwnerMessage(message: OwnerMessage): Promise<void> {
      try {
        const text = message.text.trim();
        if (text.length < 3 || text.length > MESSAGE_MAX || text.startsWith("/")) return;
        if (!(await load()).enabled.includes(message.dotId) || queued >= QUEUE_CAP) return;
        // Read now: by the time the queue gets here the Bot has answered this message.
        const reply = await ports.lastReply(message.agentId, text);
        if (!reply) return;
        queued += 1;
        const run = checks.then(() => check(message, reply));
        const settled = run.catch((error: unknown) => {
          problems.set(
            message.dotId,
            error instanceof ToollessModelError ? error.reason : "failed",
          );
          ports.diagnostic("BOT_CORRECTIONS_CHECK_FAILED");
        });
        checks = settled;
        await settled;
        queued -= 1;
      } catch {
        ports.diagnostic("BOT_CORRECTIONS_OBSERVE_FAILED");
      }
    },

    /** The approved rules a Bot's turns carry. Null when it has none. */
    async turnContext(dotId: string, missed?: () => void): Promise<string | null> {
      try {
        const rules = (await load()).items.filter(
          (item) => item.dotId === dotId && item.status === "approved",
        );
        if (!rules.length) return null;
        return [
          "Rules your owner approved from their past corrections. Follow them:",
          ...rules.map((item) => `- ${item.rule}`),
        ].join("\n");
      } catch {
        ports.diagnostic("BOT_CORRECTIONS_CONTEXT_FAILED");
        missed?.();
        return null;
      }
    },

    async execute(
      access: { ownerAllowed(): boolean },
      raw: unknown,
    ): Promise<BotCorrectionsResult> {
      const assertOwner = () => {
        if (!access.ownerAllowed()) throw new BotCorrectionsError("BOT_CORRECTIONS_DENIED");
      };
      assertOwner();
      const parsed = BotCorrectionsRequestSchema.safeParse(raw);
      if (!parsed.success) throw new BotCorrectionsError("BOT_CORRECTIONS_INVALID");
      const request = parsed.data;
      try {
        if (request.action === "get") return view(await load(), request.dotId);
        if (request.action === "set") {
          return await update((state) => {
            assertOwner();
            state.enabled = state.enabled.filter((id) => id !== request.dotId);
            if (request.enabled) state.enabled.push(request.dotId);
            // Off forgets what was only noticed once.
            else state.notes = state.notes.filter((row) => row.dotId !== request.dotId);
            problems.delete(request.dotId);
            return view(state, request.dotId);
          });
        }
        const edited = request.action === "approve" ? request.rule : undefined;
        if (edited !== undefined && hasCredential(edited))
          throw new BotCorrectionsError("BOT_CORRECTIONS_INVALID");
        return await update((state) => {
          assertOwner();
          const item = state.items.find((row) => row.id === request.id);
          const wanted = request.action === "remove" ? "approved" : "pending";
          if (!item || item.status !== wanted)
            throw new BotCorrectionsError("BOT_CORRECTIONS_CHANGED");
          if (request.action === "approve") {
            if (item.revision !== request.expectedRevision)
              throw new BotCorrectionsError("BOT_CORRECTIONS_CHANGED");
            const approved = state.items.filter(
              (row) => row.dotId === item.dotId && row.status === "approved",
            );
            if (approved.length >= RULES_PER_BOT)
              throw new BotCorrectionsError("BOT_CORRECTIONS_LIMIT");
            item.rule = edited ?? item.rule;
            item.status = "approved";
          } else {
            // Dismissed and removed kinds are remembered, so they are not suggested again.
            item.status = "dismissed";
            item.evidence = [];
          }
          item.revision += 1;
          return view(state, item.dotId);
        });
      } catch (error) {
        if (error instanceof BotCorrectionsError) throw error;
        throw new BotCorrectionsError("BOT_CORRECTIONS_UNAVAILABLE");
      }
    },
  };
}
export type BotCorrections = ReturnType<typeof createBotCorrections>;
