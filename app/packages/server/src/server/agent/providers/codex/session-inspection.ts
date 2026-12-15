// What Amble reports about one live Codex thread beside the upstream runtime info: the engine,
// skills, hooks and tools it was observed to use, its native review, and its goal. Every
// observation is tied to the client and thread that produced it, so a late response never
// describes another conversation.
import { AGENT_GOAL_METADATA_KEY, type AgentGoalSnapshot } from "@getpaseo/protocol/agent-goal";
import { openRuntimeInspection } from "../../../../features/agent-session/agent-runtime-inspection/index.js";
import { NativeReviewFindings } from "../../../../features/review/native-review/index.js";
import type { AgentRuntimeInfo, AgentStreamEvent } from "../../agent-sdk-types.js";

interface CodexInspectionClient {
  request(method: string, params?: unknown, timeoutMs?: number): Promise<unknown>;
}

export interface CodexInspectionAdmission {
  client: CodexInspectionClient;
  threadId: string | null;
  generation: number;
}

export interface CodexInspectionHost {
  client(): CodexInspectionClient | null;
  threadId(): string | null;
  isClosed(): boolean;
  cwd(): string | undefined;
  /** The runtime info subscribers last received, if any. */
  runtimeInfo(): AgentRuntimeInfo | null;
  goalSnapshot(threadId: string): AgentGoalSnapshot | undefined;
  emit(event: AgentStreamEvent): void;
}

function toRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function completeSkillManifest(response: Record<string, unknown> | undefined, skills: unknown[]) {
  if (!Array.isArray(response?.data) || skills.length > 100) return null;
  const complete = response.data.every((value) => {
    const entry = toRecord(value);
    return (
      typeof entry?.cwd === "string" &&
      Array.isArray(entry.skills) &&
      Array.isArray(entry.errors) &&
      entry.errors.length === 0
    );
  });
  if (!complete) return null;
  return skills.map((value) => {
    const skill = toRecord(value);
    return skill ? { name: skill.name, path: skill.path, enabled: skill.enabled } : null;
  });
}

export class CodexSessionInspection {
  private generation = 0;
  private readonly runtime: ReturnType<typeof openRuntimeInspection>;
  private readonly reviews: NativeReviewFindings;
  private readonly hookInspections = new WeakMap<object, string>();
  private skills: {
    entries: unknown;
    observedAt: string;
    admission: CodexInspectionAdmission;
  } | null = null;

  constructor(
    private readonly host: CodexInspectionHost,
    config: { cwd: string; mcpServers?: Record<string, unknown> },
  ) {
    this.reviews = new NativeReviewFindings(config.cwd);
    this.runtime = openRuntimeInspection(
      config.cwd ?? "",
      undefined,
      Object.keys(config.mcpServers ?? {}),
    );
  }

  /** The session moved to another thread; earlier admissions no longer apply. */
  threadChanged(): void {
    this.generation++;
  }

  /** Drop everything observed, for a rewritten thread or a closing session. */
  clear(): void {
    this.generation++;
    this.runtime.clear();
  }

  forgetSkills(): void {
    this.skills = null;
  }

  observeEngine(userAgent: unknown): void {
    this.runtime.observeEngine(userAgent);
    this.skills = null;
  }

  admit(client: CodexInspectionClient, threadId: string | null): CodexInspectionAdmission {
    return { client, threadId, generation: this.generation };
  }

  matches(admission: CodexInspectionAdmission): boolean {
    return (
      !this.host.isClosed() &&
      this.host.client() === admission.client &&
      this.host.threadId() === admission.threadId &&
      this.generation === admission.generation
    );
  }

  /** Keep the answer to `skills/list` for the thread it was asked about. */
  observeSkillList(
    admission: CodexInspectionAdmission,
    response: Record<string, unknown> | undefined,
    skills: unknown[],
  ): void {
    this.skills = {
      entries: completeSkillManifest(response, skills),
      observedAt: new Date().toISOString(),
      admission,
    };
    if (admission.threadId) this.bindSkills(admission.threadId);
    this.publish();
  }

  observeSkillListFailure(admission: CodexInspectionAdmission): void {
    this.skills = null;
    if (admission.threadId) this.runtime.observeCodexSkills(null, admission.threadId);
    this.publish();
  }

  observePromptSkills(admission: CodexInspectionAdmission, prompt: unknown, turnId: string): void {
    let changed = false;
    if (this.matches(admission) && Array.isArray(prompt)) {
      for (const block of prompt) {
        const input = toRecord(block);
        if (input?.type === "skill")
          changed =
            this.runtime.observeSkillInvocation(
              input.name,
              `${turnId}:${input.name}`,
              admission.threadId,
            ) || changed;
      }
    }
    if (changed) this.publish();
  }

  observeThreadResponse(response: unknown, sessionId: string): void {
    this.runtime.observeThreadResponse(response, sessionId);
    this.bindSkills(sessionId);
    void this.inspectHooks(sessionId);
  }

  handleHookNotification(method: string, params: unknown): boolean {
    if (method !== "hook/started" && method !== "hook/completed") return false;
    if (!this.host.isClosed() && this.runtime.observeCodexHook(params, this.host.threadId()))
      this.publish();
    return true;
  }

  observeToolCompletion(
    threadId: string | null,
    item: Parameters<ReturnType<typeof openRuntimeInspection>["observeToolItem"]>[0] & {
      type?: unknown;
    },
  ): void {
    const current = this.host.threadId();
    if (threadId !== current || !current) return;
    this.runtime.observeToolItem(item, current);
    // Publish through the existing authorized runtime-info event without a read RPC.
    const info = this.host.runtimeInfo();
    if (item.type === "mcpToolCall" && info)
      this.host.emit({
        type: "model_changed",
        provider: "codex",
        runtimeInfo: this.decorate(info),
      });
  }

  beginReview(...args: Parameters<NativeReviewFindings["begin"]>): void {
    this.reviews.begin(...args);
    this.publish();
  }

  finishReview(threadId: string | null): void {
    if (this.reviews.finish(threadId)) this.publish();
  }

  observeReview(...args: Parameters<NativeReviewFindings["observeCodex"]>): void {
    if (this.reviews.observeCodex(...args)) this.publish();
  }

  decorate(info: AgentRuntimeInfo): AgentRuntimeInfo {
    const extra = { ...info.extra };
    delete extra[AGENT_GOAL_METADATA_KEY];
    // Goal, inspection and review state belong to the live thread. An unsaved thread
    // reports no session id yet, so the live id stands in for it.
    const liveThreadId = this.host.threadId();
    const describesLiveThread =
      liveThreadId !== null && (info.sessionId === liveThreadId || info.sessionId === null);
    if (liveThreadId && describesLiveThread) {
      const goal = this.host.goalSnapshot(liveThreadId);
      if (goal) extra[AGENT_GOAL_METADATA_KEY] = goal;
    }
    delete extra["lyre.runtimeInspection"];
    const inspection =
      !this.host.isClosed() && liveThreadId && describesLiveThread
        ? this.runtime.snapshot(liveThreadId)
        : undefined;
    if (inspection) extra["lyre.runtimeInspection"] = inspection;
    delete extra["lyre.nativeReview"];
    const review = !this.host.isClosed() ? this.reviews.snapshot(liveThreadId) : undefined;
    if (review) extra["lyre.nativeReview"] = review;
    return { ...info, extra };
  }

  publish(): void {
    const info = this.host.runtimeInfo();
    if (info && !this.host.isClosed())
      this.host.emit({
        type: "model_changed",
        provider: "codex",
        runtimeInfo: this.decorate(info),
      });
  }

  private bindSkills(sessionId: string): void {
    const skills = this.skills;
    const client = this.host.client();
    if (!skills || !client || this.host.isClosed() || this.host.threadId() !== sessionId) return;
    // Ordinary startup enumerates before the first thread exists. Bind that one
    // completed response once, without carrying it across later thread generations.
    if (
      skills.admission.threadId === null &&
      skills.admission.client === client &&
      skills.admission.generation + 1 === this.generation
    ) {
      skills.admission = { client, threadId: sessionId, generation: this.generation };
    }
    if (!this.matches(skills.admission)) return;
    this.runtime.observeCodexSkills(skills.entries, sessionId, skills.observedAt);
  }

  private async inspectHooks(sessionId: string): Promise<void> {
    const client = this.host.client();
    if (
      !client ||
      this.host.isClosed() ||
      this.host.threadId() !== sessionId ||
      this.hookInspections.get(client) === sessionId
    )
      return;
    this.hookInspections.set(client, sessionId);
    const admission = this.admit(client, sessionId);
    try {
      const response = await client.request("hooks/list", { cwds: [this.host.cwd()] }, 2_000);
      if (!this.matches(admission)) return;
      this.runtime.observeCodexHooks(response, sessionId);
    } catch (error) {
      if (!this.matches(admission)) return;
      const unsupported = toRecord(error)?.code === -32601;
      this.runtime.observeCodexHooks(null, sessionId, unsupported ? "unsupported" : "unknown");
    }
    this.publish();
  }
}
