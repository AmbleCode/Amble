// Continues a Codex conversation that another account started: finds it in that account's home,
// forks it through the selected account, and when Codex cannot fork it, carries the saved history
// into a new thread. The session owns the runtime and the thread; this reaches them through
// CodexAccountTransferHost.
import {
  assertCodexAccountRolloutTransferable,
  codexAccountHistoryInstructions,
  type CodexAccountHistoryEntry,
  type CodexAccountHistoryImage,
} from "./account-handoff.js";
import { codexHomeKey, type CodexContinuationResolver } from "./continuation.js";
import {
  codexAccountFailure,
  redactedCodexAccountError,
  SafeCodexAccountError,
} from "./account-errors.js";
import { parseCodexThreadForkResponse, type CodexAppServerClient } from "./app-server-transport.js";

export type CodexContinuationOrigin = Awaited<ReturnType<CodexContinuationResolver>>;

export interface CodexAccountForkSettings {
  preset: { approvalPolicy: string; approvalsReviewer?: string; sandbox: string };
  cwd: string | undefined;
  serviceTier: string | null;
  thinkingOptionId: string | null | undefined;
}

export interface CodexAccountTransferHost<Recovery> {
  client(): CodexAppServerClient | null;
  threadId(): string | null;
  setThreadId(threadId: string | null): void;
  isClosed(): boolean;
  codexHome(): string;
  cwd(): string;
  resumeHandle(): { sessionId: string; metadata?: Record<string, unknown> } | null;
  resolveContinuation(): CodexContinuationResolver | undefined;
  /** The selected account's custom provider, when it uses one instead of a subscription. */
  customProvider(): { model_provider: string } | undefined;
  selectedThreadDefaults(): Record<string, unknown> | null;
  turnStartTimeoutMs: number;
  initializeParams(): unknown;
  isAlreadyUnarchived(error: unknown, threadId: string): boolean;

  // The bounded recovery this work runs under. An omitted argument means the current one.
  recovery(): Recovery | null;
  assertActive(recovery?: Recovery | null): void;
  timeout(recovery?: Recovery | null): number | undefined;
  createClient(home: string, recovery: Recovery | null): Promise<CodexAppServerClient>;
  ownClient(client: CodexAppServerClient, recovery: Recovery | null): void;
  disposeClient(client: CodexAppServerClient, recovery: Recovery | null): Promise<void>;

  applyDefaultModel(): Promise<string>;
  threadStartParams(model: string): Record<string, unknown>;
  forkSettings(): CodexAccountForkSettings;
  /** Read `threadId` through `historyClient` and hold it for replay. */
  stageHistory(
    client: CodexAppServerClient,
    historyClient: CodexAppServerClient,
    threadId: string | null,
    recovery?: Recovery | null,
  ): Promise<void>;
  stagedTimeline(): CodexAccountHistoryEntry[];
  adoptFork(threadId: string, response: unknown): void;
  carryHistory(history: CodexAccountHistoryEntry[], images: CodexAccountHistoryImage[]): void;
  ensureThread(): Promise<void>;
  threadReplaced(): void;
  debug(details: Record<string, unknown>, message: string): void;
}

function toRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function instructionOverride(
  source: Record<string, unknown>,
  key: string,
  fallbackSource: Record<string, unknown>,
  fallbackKey: string,
): string {
  if (typeof source[key] === "string") return source[key] as string;
  if (typeof fallbackSource[fallbackKey] === "string") return fallbackSource[fallbackKey] as string;
  return "";
}

/** Make a fork take the selected account's permissions instead of the source thread's. */
function applyForkOverrides(
  params: Record<string, unknown>,
  selected: Record<string, unknown>,
  settings: CodexAccountForkSettings,
): void {
  // Installed ThreadForkParams calls these configuration overrides and makes
  // permissions/sandbox mutually exclusive. Omission can retain source state.
  const config = { ...toRecord(params.config) };
  const { preset } = settings;
  const explicitSandbox = params.sandbox ?? config.sandbox_mode;
  const profile =
    typeof selected.default_permissions === "string" && selected.default_permissions.length > 0
      ? selected.default_permissions
      : undefined;
  params.approvalPolicy =
    params.approvalPolicy ??
    config.approval_policy ??
    selected.approval_policy ??
    preset.approvalPolicy;
  params.approvalsReviewer =
    params.approvalsReviewer ??
    config.approvals_reviewer ??
    selected.approvals_reviewer ??
    preset.approvalsReviewer;
  if (!explicitSandbox && profile) {
    params.permissions = profile;
    delete params.sandbox;
    config.default_permissions = profile;
    if (selected.permissions !== undefined) config.permissions = selected.permissions;
  } else {
    params.sandbox = explicitSandbox ?? selected.sandbox_mode ?? preset.sandbox;
    delete params.permissions;
    config.sandbox_mode = params.sandbox;
  }
  config.sandbox_workspace_write =
    config.sandbox_workspace_write ?? selected.sandbox_workspace_write ?? {};
  config.approval_policy = params.approvalPolicy;
  config.approvals_reviewer = params.approvalsReviewer;
  params.baseInstructions = instructionOverride(config, "instructions", selected, "instructions");
  params.developerInstructions = instructionOverride(
    params,
    "developerInstructions",
    selected,
    "developer_instructions",
  );
  params.runtimeWorkspaceRoots = [settings.cwd];
  params.serviceTier = settings.serviceTier ?? "default";
  if (settings.thinkingOptionId) config.model_reasoning_effort = settings.thinkingOptionId;
  params.config = config;
}

export class CodexAccountTransfer<Recovery> {
  constructor(private readonly host: CodexAccountTransferHost<Recovery>) {}

  private originHomeKey(): unknown {
    const resume = this.host.resumeHandle();
    return this.host.threadId() === resume?.sessionId ? resume?.metadata?.codexHomeKey : undefined;
  }

  /** Whether the current thread belongs to another account's home. */
  isCrossHome(): boolean {
    const originHomeKey = this.originHomeKey();
    return (
      typeof originHomeKey === "string" && originHomeKey !== codexHomeKey(this.host.codexHome())
    );
  }

  async origin(): Promise<CodexContinuationOrigin | null> {
    const originHomeKey = this.originHomeKey();
    const crossHome =
      typeof originHomeKey === "string" && originHomeKey !== codexHomeKey(this.host.codexHome());
    const threadId = this.host.threadId();
    if (!crossHome || !threadId) return null;
    const resolve = this.host.resolveContinuation();
    if (!resolve)
      throw new SafeCodexAccountError(
        "CODEX_ACCOUNT_CONTINUATION_UNAVAILABLE: The original account's conversation is unavailable.",
      );
    try {
      return await resolve({ homeKey: originHomeKey, threadId, cwd: this.host.cwd() });
    } catch (error) {
      throw codexAccountFailure(
        "CODEX_ACCOUNT_CONTINUATION_UNAVAILABLE: The original account's conversation is unavailable. Restore the original account and retry.",
        error,
      );
    }
  }

  async requireOrigin(): Promise<CodexContinuationOrigin> {
    const origin = await this.origin();
    if (!origin) throw new SafeCodexAccountError("CODEX_ACCOUNT_CONTINUATION_UNAVAILABLE");
    return origin;
  }

  requireSelectedDefaults(): Record<string, unknown> {
    const selected = this.host.selectedThreadDefaults();
    if (!selected)
      throw redactedCodexAccountError(
        "CODEX_ACCOUNT_RESUME_FAILED: The selected account configuration is unavailable. Restore the original account and retry.",
      );
    return selected;
  }

  /** Whether the selected account cannot open the creator's native history at all. */
  async requiresHistoryHandoff(origin: CodexContinuationOrigin): Promise<boolean> {
    const client = this.host.client();
    if (!client || !origin.creatorAccountId) return false;
    // Creator-owned subscription threads require a fresh native context on an API route.
    if (this.host.customProvider()) return true;
    let account: Record<string, unknown> | undefined;
    let limits: Record<string, unknown> | undefined;
    try {
      account = toRecord(await client.request("account/read", { refreshToken: false }, 15_000));
      limits = toRecord(await client.request("account/rateLimits/read", {}, 15_000));
    } catch (error) {
      throw codexAccountFailure(
        "CODEX_ACCOUNT_HISTORY_UNAVAILABLE: Verify the selected account and retry switching.",
        error,
      );
    }
    if (toRecord(account?.account)?.type !== "chatgpt" || typeof limits?.accountId !== "string")
      throw new SafeCodexAccountError(
        "CODEX_ACCOUNT_HISTORY_UNAVAILABLE: Verify the selected account and retry switching.",
      );
    return limits.accountId !== origin.creatorAccountId;
  }

  async restore(origin: CodexContinuationOrigin): Promise<void> {
    this.host.assertActive();
    this.requireSelectedDefaults();
    if (await this.fork(origin)) return;
    this.host.assertActive();
    await this.startWithHistory(origin);
  }

  private async fork(origin: CodexContinuationOrigin): Promise<boolean> {
    const client = this.host.client();
    const previousThread = this.host.threadId();
    if (!client || !previousThread) return false;
    const recovery = this.host.recovery();
    try {
      // The resolver has already checked the native home, thread and project.
      // Fork through the selected account so native history (including images,
      // compaction and tools) survives without rewriting the original rollout.
      const model = await this.host.applyDefaultModel();
      this.host.assertActive(recovery);
      const params = this.host.threadStartParams(model);
      applyForkOverrides(params, this.requireSelectedDefaults(), this.host.forkSettings());
      const response = parseCodexThreadForkResponse(
        await this.host.client()!.request(
          "thread/fork",
          {
            ...params,
            threadId: previousThread,
            path: origin.path,
            modelProvider: this.host.customProvider()?.model_provider ?? "openai",
            excludeTurns: true,
            // Carry any native goal without starting work before hydration and
            // the replacement session's existing admitted user-turn path.
            deferGoalContinuation: true,
          },
          this.host.timeout() ?? this.host.turnStartTimeoutMs,
        ),
      );
      if (!response.thread.id || response.thread.id === previousThread)
        throw new Error("Codex did not return a new account thread");
      // Hydrate the candidate without exposing it through describePersistence.
      await this.host.stageHistory(this.host.client()!, this.host.client()!, response.thread.id);
      this.host.assertActive(recovery);
      this.host.adoptFork(response.thread.id, response);
      return true;
    } catch {
      this.host.assertActive(recovery);
      // Older runtimes and account policies can reject forks. Preserve the
      // existing checked text/image transfer and its explicit recovery errors.
      this.host.setThreadId(this.host.isClosed() ? null : previousThread);
      this.host.debug(
        { threadId: previousThread, errorCode: "CODEX_ACCOUNT_RESUME_FAILED" },
        "Native account fork unavailable; checking saved history transfer",
      );
      return false;
    }
  }

  /** Unarchive the thread in the home that owns it. */
  async unarchive(threadId: string, origin: CodexContinuationOrigin | null): Promise<void> {
    const recovery = this.host.recovery();
    this.host.assertActive(recovery);
    const sourceClient = origin
      ? await this.host.createClient(origin.home, recovery)
      : this.host.client();
    if (!sourceClient) return;
    this.host.ownClient(sourceClient, recovery);
    try {
      this.host.assertActive(recovery);
      if (origin) {
        await sourceClient.request(
          "initialize",
          this.host.initializeParams(),
          this.host.timeout(recovery),
        );
        this.host.assertActive(recovery);
        sourceClient.notify("initialized", {});
      }
      try {
        await sourceClient.request("thread/unarchive", { threadId }, this.host.timeout(recovery));
      } catch (error) {
        if (!this.host.isAlreadyUnarchived(error, threadId)) throw error;
      }
    } finally {
      if (origin) await this.host.disposeClient(sourceClient, recovery);
    }
  }

  private async startWithHistory(origin: CodexContinuationOrigin): Promise<void> {
    const recovery = this.host.recovery();
    this.host.assertActive(recovery);
    const previousThread = this.host.threadId();
    const images = await assertCodexAccountRolloutTransferable(origin.path);
    this.host.assertActive(recovery);
    // Read through the original account's existing history owner. Never change
    // rollout ownership, copy credentials, or use Codex's cloud-only history RPC.
    const historyClient = await this.host.createClient(origin.home, recovery);
    try {
      this.host.assertActive(recovery);
      await historyClient.request(
        "initialize",
        this.host.initializeParams(),
        this.host.timeout(recovery),
      );
      this.host.assertActive(recovery);
      historyClient.notify("initialized", {});
      // Current native paginated history is available after loading the thread;
      // a cold includeTurns read reports list_turns is not supported yet.
      await historyClient.request(
        "thread/resume",
        {
          threadId: previousThread,
          path: origin.path,
          cwd: this.host.cwd(),
          // The source thread may name a saved provider which is absent from
          // this history process's catalog. The built-in provider needs no
          // custom configuration and this process never starts an inference turn.
          modelProvider: "openai",
        },
        this.host.timeout() ?? this.host.turnStartTimeoutMs,
      );
      this.host.assertActive(recovery);
      await this.host.stageHistory(historyClient, historyClient, this.host.threadId(), recovery);
    } catch {
      throw new SafeCodexAccountError(
        "CODEX_ACCOUNT_HISTORY_UNAVAILABLE: Restore the original account and retry switching this conversation.",
      );
    } finally {
      await this.host.disposeClient(historyClient, recovery);
    }
    this.host.assertActive(recovery);
    const history = this.host.stagedTimeline();
    codexAccountHistoryInstructions(history);
    if (!history.length)
      throw new SafeCodexAccountError(
        "CODEX_ACCOUNT_HISTORY_UNAVAILABLE: The saved conversation history is unavailable. Restore the original account.",
      );
    this.host.carryHistory(history, images);
    this.host.setThreadId(null);
    try {
      await this.host.ensureThread();
      this.host.threadReplaced();
    } catch (error) {
      this.host.setThreadId(this.host.isClosed() ? null : previousThread);
      throw error;
    }
  }
}
