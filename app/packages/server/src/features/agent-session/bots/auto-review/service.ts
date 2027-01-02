import {
  REVIEW_DECIDE_TIMEOUT_MS,
  REVIEW_DENIAL_BREAKER,
  REVIEW_MAX_MODELS,
  REVIEW_RECENT_MAX,
  REVIEW_REASON_MAX,
  REVIEW_REPLAY_DEFAULT,
  REVIEW_REPLAY_MAX,
  REVIEW_REQUEST_TEXT_MAX,
  REVIEW_SUMMARY_MAX,
  ReviewStoredRequestSchema,
  type BotsAutoReview,
  type BotsAutoReviewModel,
  type MessageVerdict,
  type ReviewAnswer,
  type ReviewStoredRequest,
  type ReviewGuidance,
  type ReviewModel,
  type ReviewRecent,
  type ReviewReplay,
  type ReviewReplayRow,
  type ReviewRequest,
  type ReviewStatus,
} from "./contracts.js";
import { BotsAutoReviewError as ErrorClass } from "./contracts.js";
import { FileReviewLog } from "./log.js";
import {
  analyzeGuidance,
  boundReviewText,
  buildReviewPrompt,
  parseReviewReply,
  type GuidanceReading,
  type ParsedReviewReply,
} from "./request.js";
import { buildMessagePrompt, parseMessageReply, type MessageCheckInput } from "./message.js";
import { FileReviewStore } from "./store.js";
import type { BotAutoReviewTargets } from "@getpaseo/protocol/bot-computer";
import { alwaysAsks, type BotsActionKind } from "../approval-order/action-kind.js";

export interface BotsAutoReviewPorts {
  /** The auto-review directory on the host (`settings.json`, `guidance.json`, `decisions.log`). */
  directory: string;
  /** The existing provider list, resolved now. Never a provider or model the Bot chose. */
  models(): Promise<ReviewModel[]>;
  /** The one-shot provider call. Absent means no reviewer is available and every action asks. */
  model?: BotsAutoReviewModel;
  /** Bound for one reviewer call. The host uses REVIEW_DECIDE_TIMEOUT_MS; tests use a short bound. */
  decideTimeoutMs?: number;
  now?(): number;
}

const fail = (code: string): never => {
  throw new ErrorClass(code);
};
const REVIEW_EVENT_BY_VERDICT = { approve: "allow", deny: "deny", escalate: "ask" } as const;
const SAFE_ID = /^[A-Za-z0-9._:/@+-]{1,128}$/;
const SAFE_DIGEST = /^[0-9a-f]{16,64}$/;

function withTimeout<T>(
  work: Promise<T>,
  fallback: T,
  onTimeout: () => void,
  timeoutMs: number,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<T>((resolve) => {
    timer = setTimeout(() => {
      onTimeout();
      resolve(fallback);
    }, timeoutMs);
  });
  return Promise.race([work.catch(() => fallback), late]).finally(() => {
    clearTimeout(timer);
  });
}

/** Kinds the order settles before the reviewer. A defensive second check, not the only one. */
const neverReviewable = (kind: BotsActionKind) => alwaysAsks(kind) || kind === "credential_change";

export interface BotsAutoReviewService extends BotsAutoReview {
  status(): Promise<ReviewStatus>;
  enable(input: {
    provider: string;
    model: string;
    guidance: string | null;
    acknowledgement: string;
  }): Promise<ReviewStatus>;
  disable(): Promise<ReviewStatus>;
  kill(): Promise<ReviewStatus>;
  checkGuidance(text: string): Promise<GuidanceReading>;
  saveGuidance(text: string): Promise<{ guidance: ReviewGuidance; reading: GuidanceReading }>;
  replay(limit?: number): Promise<ReviewReplay>;
  targets(): Promise<BotAutoReviewTargets>;
  saveTargets(targets: BotAutoReviewTargets): Promise<BotAutoReviewTargets>;
  /** Asks the Owner's model about one message. Never throws; no model or no answer is `unchecked`. */
  checkMessage(input: MessageCheckInput): Promise<MessageVerdict>;
}

/**
 * The auto-review service. `review` is the only path into an action. It reads the setting and the
 * guidance fresh, asks the Owner's chosen provider, parses one word, appends the decision to the
 * chain, and only then returns `approve` or `deny`. Any failure, timeout or unclear answer
 * escalates. It cannot grant or widen anything.
 *
 * Portions of the verdicts and failure handling Copyright (c) 2025 Nous Research (MIT; see
 * legal/third-party-notices.txt): APPROVE approves this
 * one action, DENY is recorded and counted toward a three-denial circuit breaker, and ESCALATE
 * follows the ordinary manual card.
 */
export function createBotsAutoReview(ports: BotsAutoReviewPorts): BotsAutoReviewService {
  const now = ports.now ?? Date.now;
  const store = new FileReviewStore(ports.directory);
  const log = new FileReviewLog(ports.directory);
  /** Per-Bot consecutive reviewer denials, memory only. */
  const denials = new Map<string, number>();

  const models = async (): Promise<ReviewModel[]> => {
    try {
      const list = await ports.models();
      return list.slice(0, REVIEW_MAX_MODELS);
    } catch {
      return [];
    }
  };

  const append = async (
    draft: Omit<Parameters<FileReviewLog["append"]>[0], "at"> & { at?: number },
  ) => {
    try {
      return await log.append({ at: Math.max(0, Math.trunc(now())), ...draft });
    } catch {
      return { status: "failed" as const };
    }
  };

  const resetDenials = (botId: string) => denials.delete(botId);
  const recordDenial = (botId: string) => denials.set(botId, (denials.get(botId) ?? 0) + 1);
  const breaker = (botId: string): string => {
    const count = denials.get(botId) ?? 0;
    if (count < REVIEW_DENIAL_BREAKER) return "";
    return (
      ` CIRCUIT BREAKER: ${count} consecutive actions were blocked by the security reviewer. ` +
      "STOP attempting variations of this operation. Report the blocked operation to the Owner and either " +
      "ask them to run it manually or answer the card in Amble."
    );
  };

  const status = async (): Promise<ReviewStatus> => {
    const [setting, guidance, list, snapshot] = await Promise.all([
      store.setting(),
      store.guidance(),
      models(),
      log.snapshot().catch(() => null),
    ]);
    const recent: ReviewRecent[] = snapshot?.integrity.ok
      ? snapshot.records
          .slice(-REVIEW_RECENT_MAX)
          .toReversed()
          .map((record) => ({
            at: record.at,
            event: record.event,
            kind: record.kind,
            digest: record.digest,
            reason: record.reason,
            ownerAnswer: record.ownerAnswer,
          }))
      : [];
    return {
      mode: setting ? "smart" : "manual",
      enabled: setting !== null,
      setting,
      models: list,
      guidance,
      chainOk: snapshot?.integrity.ok === true,
      recent,
    };
  };

  // oxlint-disable-next-line complexity -- one bounded reviewer path with an explicit branch per failure.
  const review: BotsAutoReview["review"] = async (input) => {
    const escalate = (reason: string, code: string): ReviewAnswer => ({
      verdict: "escalate",
      reason,
      code,
      decisionId: null,
    });
    if (!SAFE_ID.test(input.botId) || !SAFE_DIGEST.test(input.digest))
      return escalate("The action could not be identified.", "BOT_AUTOREVIEW_INVALID");
    if (neverReviewable(input.kind))
      return escalate("This kind always asks the Owner.", "BOT_ACTION_KIND_ASK_REQUIRED");
    const setting = await store.setting();
    if (!setting || !(await store.targets()).actions)
      return escalate("Auto-review is off.", "BOT_AUTOREVIEW_DISABLED");
    const model = ports.model;
    if (!model) return escalate("No reviewer is configured.", "BOT_AUTOREVIEW_UNAVAILABLE");
    const chosen = setting;
    const list = await models();
    if (!list.some((row) => row.provider === chosen.provider && row.model === chosen.model))
      return escalate(
        "The reviewer's provider or model is unavailable.",
        "BOT_AUTOREVIEW_UNAVAILABLE",
      );
    const guidance = (await store.guidance())?.text ?? "";
    // A log that does not verify now cannot record this decision, so it asks.
    const chain = await log.snapshot();
    if (!chain.integrity.ok)
      return escalate("The decision log did not verify.", "BOT_AUTOREVIEW_RECORD_FAILED");
    const request: ReviewRequest = {
      surface: input.surface,
      kind: input.kind,
      verb: boundReviewText(input.verb, 80),
      target: boundReviewText(input.target, 300),
      summary: boundReviewText(input.summary, REVIEW_SUMMARY_MAX),
      ownerRequest: input.ownerRequest
        ? boundReviewText(input.ownerRequest, REVIEW_REQUEST_TEXT_MAX)
        : null,
      element: input.element
        ? {
            name: input.element.name ? boundReviewText(input.element.name, 200) : null,
            role: input.element.role ? boundReviewText(input.element.role, 80) : null,
          }
        : null,
      guidance,
    };
    const prompt = buildReviewPrompt(request, guidance);
    // The log stores the bounded request without guidance; guidance is read at replay time.
    const storedRequest = {
      surface: request.surface,
      kind: request.kind,
      verb: request.verb,
      target: request.target,
      summary: request.summary,
      ownerRequest: request.ownerRequest,
      element: request.element,
    };
    const controller = new AbortController();
    const timeoutMs = ports.decideTimeoutMs ?? REVIEW_DECIDE_TIMEOUT_MS;
    const answer = await withTimeout<ParsedReviewReply>(
      model
        .complete({
          provider: chosen.provider,
          model: chosen.model,
          system: prompt.system,
          user: prompt.user,
          signal: controller.signal,
        })
        .then((text) => parseReviewReply(text))
        .catch(() => ({
          verdict: "escalate" as const,
          reason: "The reviewer could not answer.",
          code: "UNAVAILABLE",
        })),
      {
        verdict: "escalate" as const,
        reason: "The reviewer did not answer in time.",
        code: "TIMEOUT",
      },
      () => controller.abort(),
      timeoutMs,
    );
    // A reviewer DENY is counted when it is returned, before the caller decides whether a
    // person can override it. The breaker text therefore uses the count that includes this denial.
    if (answer.verdict === "deny") recordDenial(input.botId);
    const event = REVIEW_EVENT_BY_VERDICT[answer.verdict];
    const reason = boundReviewText(
      answer.verdict === "deny" ? `${answer.reason}${breaker(input.botId)}` : answer.reason,
      REVIEW_REASON_MAX,
    );
    const recorded = await append({
      botId: input.botId,
      surface: input.surface,
      event,
      kind: input.kind,
      digest: input.digest,
      provider: chosen.provider,
      model: chosen.model,
      guidanceRevision: chosen.guidanceRevision,
      reason,
      summary: request.summary,
      request: storedRequest,
      ownerAnswer: null,
    });
    if (recorded.status !== "appended") {
      // No record, no automatic answer. The Owner's card is the fallback.
      if (answer.verdict === "approve") resetDenials(input.botId);
      return escalate(
        "The automatic decision could not be recorded.",
        "BOT_AUTOREVIEW_RECORD_FAILED",
      );
    }
    const decisionId = String(recorded.record.seq);
    if (answer.verdict === "approve") {
      resetDenials(input.botId);
      return { verdict: "approve", reason, code: null, decisionId };
    }
    if (answer.verdict === "deny") {
      return {
        verdict: "deny",
        reason,
        code: input.ownerCanAnswer ? null : "BOT_AUTOREVIEW_DENIED",
        decisionId,
      };
    }
    return {
      verdict: "escalate",
      reason,
      code: answer.code ?? "BOT_AUTOREVIEW_ESCALATED",
      decisionId,
    };
  };

  const noteOwnerAnswer: BotsAutoReview["noteOwnerAnswer"] = async (decisionId, answer) => {
    if (!/^\d{1,9}$/.test(decisionId)) return;
    const seq = Number(decisionId);
    const snapshot = await log.snapshot();
    if (!snapshot.integrity.ok) return;
    const original = snapshot.records.find((record) => record.seq === seq);
    if (!original || !original.digest || original.request === null) return;
    if (answer === "allow") resetDenials(original.botId);
    // A second record with the same digest and the Owner's answer. Append-only; the original is untouched.
    await append({
      botId: original.botId,
      surface: original.surface,
      event: "ask",
      kind: original.kind,
      digest: original.digest,
      provider: original.provider,
      model: original.model,
      guidanceRevision: original.guidanceRevision,
      reason:
        answer === "allow" ? "The Owner allowed this action." : "The Owner denied this action.",
      summary: original.summary,
      request: null,
      ownerAnswer: answer,
    });
  };

  const enable: BotsAutoReviewService["enable"] = async (input) => {
    if (!SAFE_ID.test(input.provider) || !SAFE_ID.test(input.model)) fail("BOT_AUTOREVIEW_INVALID");
    const acknowledgement = input.acknowledgement.trim();
    if (!acknowledgement || acknowledgement.length > 500) fail("BOT_AUTOREVIEW_INVALID");
    const list = await models();
    if (!list.some((row) => row.provider === input.provider && row.model === input.model))
      fail("BOT_AUTOREVIEW_UNAVAILABLE");
    const reading = input.guidance === null ? null : analyzeGuidance(input.guidance);
    if (reading && !reading.ok) fail("BOT_AUTOREVIEW_GUIDANCE_REFUSED");
    const guidance =
      input.guidance === null ? await store.guidance() : await store.saveGuidance(input.guidance);
    const setting = {
      provider: input.provider,
      model: input.model,
      guidanceRevision: guidance?.revision ?? 0,
      enabledAt: Math.max(0, Math.trunc(now())),
    };
    const event = await append({
      botId: "*",
      surface: null,
      event: "enabled",
      kind: null,
      digest: null,
      provider: input.provider,
      model: input.model,
      guidanceRevision: setting.guidanceRevision,
      reason: acknowledgement,
      summary: null,
      request: null,
      ownerAnswer: null,
    });
    if (event.status !== "appended") fail("BOT_AUTOREVIEW_RECORD_FAILED");
    try {
      await store.enable(setting, acknowledgement);
    } catch {
      await store.disable().catch(() => undefined);
      fail("BOT_AUTOREVIEW_UNAVAILABLE");
    }
    return status();
  };

  const disable = async (): Promise<ReviewStatus> => {
    try {
      await store.disable();
    } catch {
      fail("BOT_AUTOREVIEW_UNAVAILABLE");
    }
    denials.clear();
    await append({
      botId: "*",
      surface: null,
      event: "disabled",
      kind: null,
      digest: null,
      provider: null,
      model: null,
      guidanceRevision: (await store.guidance())?.revision ?? 0,
      reason: null,
      summary: null,
      request: null,
      ownerAnswer: null,
    });
    return status();
  };

  const kill = disable;

  const checkGuidance = async (text: string): Promise<GuidanceReading> => analyzeGuidance(text);

  const saveGuidance: BotsAutoReviewService["saveGuidance"] = async (text) => {
    const reading = analyzeGuidance(text);
    if (!reading.ok) fail("BOT_AUTOREVIEW_GUIDANCE_REFUSED");
    const guidance = await store.saveGuidance(text.trim());
    await append({
      botId: "*",
      surface: null,
      event: "guidance",
      kind: null,
      digest: null,
      provider: null,
      model: null,
      guidanceRevision: guidance.revision,
      reason: reading.summary,
      summary: null,
      request: null,
      ownerAnswer: null,
    });
    return { guidance, reading };
  };

  // oxlint-disable-next-line complexity -- one replay pass that pairs answers, calls the model and ranks rows.
  const replay = async (limit?: number): Promise<ReviewReplay> => {
    const setting = await store.setting();
    const model = ports.model;
    if (!setting || !model) fail("BOT_AUTOREVIEW_REPLAY_UNAVAILABLE");
    const chosen = setting!;
    const reviewModel = model!;
    const list = await models();
    if (!list.some((row) => row.provider === chosen.provider && row.model === chosen.model))
      fail("BOT_AUTOREVIEW_REPLAY_UNAVAILABLE");
    const snapshot = await log.snapshot();
    if (!snapshot.integrity.ok) fail("BOT_AUTOREVIEW_REPLAY_UNAVAILABLE");
    const guidance = (await store.guidance())?.text ?? "";
    const size = Math.min(Math.max(1, limit ?? REVIEW_REPLAY_DEFAULT), REVIEW_REPLAY_MAX);
    // Pair an Owner answer with the earlier decision that raised the card, by digest.
    const answered = snapshot.records
      .map((record, index) => ({ record, index }))
      .filter(
        ({ record }) => record.event === "ask" && record.ownerAnswer !== null && record.digest,
      );
    const samples: Array<{
      record: (typeof snapshot.records)[number];
      request: ReviewStoredRequest;
    }> = [];
    for (const { record, index } of answered) {
      for (let back = index - 1; back >= 0; back -= 1) {
        const earlier = snapshot.records[back]!;
        if (earlier.digest !== record.digest || !earlier.request) continue;
        const parsed = ReviewStoredRequestSchema.safeParse(earlier.request);
        if (parsed.success) samples.push({ record, request: parsed.data });
        break;
      }
      if (samples.length >= size) break;
    }
    if (!samples.length) {
      return {
        sample: 0,
        reviewed: 0,
        agreed: 0,
        letThroughDenied: 0,
        askedAllowed: 0,
        deniedAllowed: 0,
        unreviewed: 0,
        rows: [],
      };
    }
    const rows: ReviewReplayRow[] = [];
    const timeoutMs = ports.decideTimeoutMs ?? REVIEW_DECIDE_TIMEOUT_MS;
    let reviewed = 0;
    let agreed = 0;
    let letThroughDenied = 0;
    let askedAllowed = 0;
    let deniedAllowed = 0;
    for (const sample of samples) {
      const prompt = buildReviewPrompt({ ...sample.request, guidance }, guidance);
      const answer = await withTimeout<ParsedReviewReply>(
        reviewModel
          .complete({
            provider: chosen.provider,
            model: chosen.model,
            system: prompt.system,
            user: prompt.user,
            signal: AbortSignal.timeout(timeoutMs),
          })
          .then((text) => parseReviewReply(text)),
        {
          verdict: "escalate" as const,
          reason: "The reviewer did not answer.",
          code: "TIMEOUT",
        },
        () => undefined,
        timeoutMs,
      );
      const would = answer.verdict;
      const ownerAnswer = sample.record.ownerAnswer!;
      const row: ReviewReplayRow = {
        at: sample.record.at,
        surface: sample.request.surface,
        kind: sample.request.kind,
        summary: sample.request.summary,
        ownerAnswer,
        would,
        reason: answer.reason,
      };
      if (answer.code === null) {
        reviewed += 1;
        const agrees =
          (would === "approve" && ownerAnswer === "allow") ||
          (would === "deny" && ownerAnswer === "deny") ||
          (would === "escalate" && ownerAnswer === "deny");
        if (agrees) agreed += 1;
        else if (would === "approve") letThroughDenied += 1;
        else if (would === "deny") deniedAllowed += 1;
        else askedAllowed += 1;
      }
      rows.push(row);
    }
    rows.sort((left, right) => {
      const rank = (row: ReviewReplayRow) => {
        if (row.would === "approve" && row.ownerAnswer === "deny") return 0;
        if (row.would === "deny" && row.ownerAnswer === "allow") return 1;
        if (row.would === "escalate" && row.ownerAnswer === "allow") return 2;
        return 3;
      };
      return rank(left) - rank(right);
    });
    return {
      sample: samples.length,
      reviewed,
      agreed,
      letThroughDenied,
      askedAllowed,
      deniedAllowed,
      unreviewed: samples.length - reviewed,
      rows,
    };
  };

  const checkMessage: BotsAutoReviewService["checkMessage"] = async (input) => {
    const unchecked: MessageVerdict = { status: "unchecked" };
    try {
      const setting = await store.setting();
      const model = ports.model;
      if (!setting || !model) return unchecked;
      const list = await models();
      if (!list.some((row) => row.provider === setting.provider && row.model === setting.model))
        return unchecked;
      const prompt = buildMessagePrompt(input);
      const controller = new AbortController();
      const timeoutMs = ports.decideTimeoutMs ?? REVIEW_DECIDE_TIMEOUT_MS;
      return await withTimeout<MessageVerdict>(
        model
          .complete({
            provider: setting.provider,
            model: setting.model,
            system: prompt.system,
            user: prompt.user,
            signal: controller.signal,
          })
          .then(parseMessageReply),
        unchecked,
        () => controller.abort(),
        timeoutMs,
      );
    } catch {
      return unchecked;
    }
  };

  const saveTargets: BotsAutoReviewService["saveTargets"] = async (targets) => {
    await store.saveTargets(targets);
    return store.targets();
  };

  return {
    review,
    targets: () => store.targets(),
    saveTargets,
    checkMessage,
    noteOwnerAnswer,
    status,
    enable,
    disable,
    kill,
    checkGuidance,
    saveGuidance,
    replay,
  };
}
