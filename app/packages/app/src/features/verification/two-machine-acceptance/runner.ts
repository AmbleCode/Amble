import type { AgentProvider } from "@getpaseo/protocol/agent-types";
import type { AcceptanceStage } from "./model";

export const AGENT_CASE_TIMEOUT_MS = 90_000;
const REQUEST_TIMEOUT_MS = 30_000;
const RESULT_MARKER = "LYRE_ACCEPTANCE_DONE";

class CaseRequestTimeout extends Error {}

async function bounded<T>(request: Promise<T>, timeoutMs = REQUEST_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      request,
      new Promise<T>((_, reject) => {
        timer = setTimeout(
          () => reject(new CaseRequestTimeout("Timed out waiting for host")),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface AgentCaseSelection {
  id: string;
  executionServerId: string;
  workspaceId: string;
  cwd: string;
  provider: AgentProvider;
  model: string;
  /** Explicit intent on hosts advertising the delegated capability policy. */
  crossHostOrchestration?: true;
  /** Set only after the selected remote provider is mapped to this source by host config. */
  modelSourceServerId?: string;
  /** Prepared through the execution host's authorized project-file gateway. */
  fileChallenge?: { relativePath: string; expected: string };
  /** A longer no-tools turn to give the operator time to request cancellation. */
  cancelProbe?: boolean;
}

export interface AgentCaseClient {
  createAgent(input: {
    provider: AgentProvider;
    model: string;
    cwd: string;
    workspaceId: string;
    initialPrompt?: string;
    clientMessageId: string;
    confirmRemoteAgent: boolean;
    crossHostOrchestration?: true;
    idempotencyKey?: string;
  }): Promise<{ id: string }>;
  sendAgentMessage?(
    agentId: string,
    text: string,
    options: { messageId: string; confirmRemoteAgent: boolean },
  ): Promise<unknown>;
  waitForFinish(
    agentId: string,
    timeoutMs: number,
  ): Promise<{
    status: string;
    final: AgentSnapshot | null;
    error: string | null;
    lastMessage: string | null;
  }>;
  fetchAgent(agentId: string): Promise<{ agent: AgentSnapshot } | null>;
  cancelAgent(agentId: string): Promise<void>;
}

interface AgentSnapshot {
  id: string;
  status: string;
  provider?: string;
  model?: string | null;
  cwd?: string;
  workspaceId?: string;
}

type Finish = Awaited<ReturnType<AgentCaseClient["waitForFinish"]>>;
type Fetched = Awaited<ReturnType<AgentCaseClient["fetchAgent"]>>;

function matchesSelection(
  agent: AgentSnapshot | undefined | null,
  selection: AgentCaseSelection,
): boolean {
  return (
    agent?.provider === selection.provider &&
    agent.model === selection.model &&
    agent.cwd === selection.cwd &&
    agent.workspaceId === selection.workspaceId
  );
}

function completedAgent(
  finish: Finish,
  fetched: Fetched,
  agentId: string,
  selection: AgentCaseSelection,
): boolean {
  return (
    finish.status === "idle" &&
    !finish.error &&
    finish.final?.id === agentId &&
    finish.final.status === "idle" &&
    matchesSelection(finish.final, selection) &&
    fetched?.agent.id === agentId &&
    fetched.agent.status === "idle" &&
    matchesSelection(fetched.agent, selection)
  );
}

function completedResult(
  finish: Finish,
  fetched: Fetched,
  agentId: string,
  expected: string,
  selection: AgentCaseSelection,
): boolean {
  return (
    completedAgent(finish, fetched, agentId, selection) && finish.lastMessage?.trim() === expected
  );
}

function interrupted(control: AgentCaseControl): boolean {
  return control.signal.aborted || !control.isCurrent();
}

function validSelection(selection: AgentCaseSelection): boolean {
  return Boolean(selection.workspaceId && selection.cwd && selection.model);
}

function promptForSelection(selection: AgentCaseSelection): string {
  if (selection.fileChallenge)
    return `Acceptance check in this approved disposable workspace. Read the first line of relative file ${selection.fileChallenge.relativePath} using the file-read tool. Reply with exactly that line and no other text. Do not write files or run commands.`;
  if (selection.cancelProbe)
    return "Cancellation acceptance check in this approved disposable workspace. Do not use tools or change files. Write 500 short numbered lines, one number per line, beginning at 1.";
  return `Acceptance check in this already approved disposable workspace. Do not use tools or change files. Reply with exactly ${RESULT_MARKER}.`;
}

function failedRequest(
  error: unknown,
  agentId: string | null,
  control: AgentCaseControl,
): AgentCaseOutcome {
  if (control.signal.aborted)
    return { status: "blocked", code: "USER_STOPPED", evidence: ["USER_STOPPED"], agentId };
  if (error instanceof CaseRequestTimeout)
    return { status: "blocked", code: "REQUEST_TIMEOUT", evidence: ["TIMEOUT"], agentId };
  return agentId
    ? { status: "fail", code: "RESULT_REQUEST_FAILED", evidence: ["AGENT_ERROR"], agentId }
    : { status: "fail", code: "DISPATCH_REJECTED", evidence: ["DISPATCH_REJECTED"], agentId };
}

async function createBounded(
  client: AgentCaseClient,
  input: Parameters<AgentCaseClient["createAgent"]>[0],
  control: AgentCaseControl,
): Promise<{ id: string }> {
  let expired = false;
  const pending = client.createAgent(input);
  void pending.then(
    (agent) => {
      if (expired || control.signal.aborted)
        void client.cancelAgent(agent.id).catch(() => undefined);
      return undefined;
    },
    () => undefined,
  );
  try {
    return await bounded(pending);
  } catch (error) {
    expired = true;
    throw error;
  }
}

/** Reusing one host-owned idempotency key must return the same agent before one message runs. */
export async function runDuplicateCase(
  selection: AgentCaseSelection,
  client: AgentCaseClient,
  control: AgentCaseControl,
): Promise<AgentCaseOutcome> {
  if (!client.sendAgentMessage || !validSelection(selection) || !control.isCurrent()) {
    return {
      status: "blocked",
      code: "DUPLICATE_TEST_UNAVAILABLE",
      evidence: ["CASE_NOT_AUTOMATED"],
      agentId: null,
    };
  }
  const idempotencyKey = `two-machine:${control.runId}:${selection.id}`;
  const options = {
    provider: selection.provider,
    model: selection.model,
    cwd: selection.cwd,
    workspaceId: selection.workspaceId,
    clientMessageId: idempotencyKey,
    idempotencyKey,
    confirmRemoteAgent: true,
    ...(selection.crossHostOrchestration ? { crossHostOrchestration: true as const } : {}),
  };
  let firstId: string | null = null;
  try {
    const first = await createBounded(client, options, control);
    firstId = first.id;
    control.onAgentCreated(first.id);
    control.onStage?.("create");
    if (interrupted(control)) {
      await client.cancelAgent(first.id).catch(() => undefined);
      return {
        status: "blocked",
        code: "RUN_INTERRUPTED",
        evidence: ["USER_STOPPED"],
        agentId: first.id,
      };
    }
    const duplicate = await createBounded(client, options, control);
    if (duplicate.id !== first.id) {
      await Promise.allSettled([client.cancelAgent(first.id), client.cancelAgent(duplicate.id)]);
      return {
        status: "fail",
        code: "DUPLICATE_AGENT_CREATED",
        evidence: ["AGENT_ERROR"],
        agentId: first.id,
      };
    }
    if (interrupted(control)) {
      await client.cancelAgent(first.id).catch(() => undefined);
      return {
        status: "blocked",
        code: "RUN_INTERRUPTED",
        evidence: ["USER_STOPPED"],
        agentId: first.id,
      };
    }
    await bounded(
      client.sendAgentMessage(
        first.id,
        `Acceptance check in this approved disposable workspace. Do not use tools or change files. Reply with exactly ${RESULT_MARKER}.`,
        {
          messageId: `${idempotencyKey}:prompt`,
          confirmRemoteAgent: true,
        },
      ),
    );
    const finish = await bounded(
      client.waitForFinish(first.id, AGENT_CASE_TIMEOUT_MS),
      AGENT_CASE_TIMEOUT_MS + 10_000,
    );
    if (finish.status === "timeout") {
      await client.cancelAgent(first.id).catch(() => undefined);
      return { status: "blocked", code: "AGENT_TIMEOUT", evidence: ["TIMEOUT"], agentId: first.id };
    }
    control.onStage?.("running");
    if (interrupted(control)) {
      await client.cancelAgent(first.id).catch(() => undefined);
      return {
        status: "blocked",
        code: "RUN_INTERRUPTED",
        evidence: ["USER_STOPPED"],
        agentId: first.id,
      };
    }
    const fetched = await bounded(client.fetchAgent(first.id), 10_000);
    control.onStage?.("fetch");
    if (interrupted(control)) {
      return {
        status: "blocked",
        code: "RUN_INTERRUPTED",
        evidence: ["HOST_CHANGED"],
        agentId: first.id,
      };
    }
    if (!completedResult(finish, fetched, first.id, RESULT_MARKER, selection)) {
      return {
        status: "fail",
        code: "DUPLICATE_RESULT_UNVERIFIED",
        evidence: ["RESULT_MISSING"],
        agentId: first.id,
      };
    }
    control.onStage?.("verify");
    return {
      status: "pass",
      code: "DUPLICATE_RESULT_VERIFIED",
      evidence: [
        "DUPLICATE_REJECTED",
        "AGENT_COMPLETED",
        "RESULT_MARKER_OBSERVED",
        "EXECUTION_HOST_OBSERVED",
      ],
      agentId: first.id,
    };
  } catch (error) {
    if (firstId) await bounded(client.cancelAgent(firstId), 10_000).catch(() => undefined);
    return {
      status: error instanceof CaseRequestTimeout ? "blocked" : "fail",
      code: error instanceof CaseRequestTimeout ? "REQUEST_TIMEOUT" : "DUPLICATE_REQUEST_FAILED",
      evidence: [error instanceof CaseRequestTimeout ? "TIMEOUT" : "DISPATCH_REJECTED"],
      agentId: firstId,
    };
  }
}

export interface AgentCaseOutcome {
  status: "pass" | "fail" | "blocked";
  code: string;
  evidence: string[];
  agentId: string | null;
}

export interface AgentCaseControl {
  signal: AbortSignal;
  /** Runtime identity check before and after host calls; rejects stale client generations. */
  isCurrent(): boolean;
  onAgentCreated(agentId: string): void;
  onStage?(stage: AcceptanceStage): void;
  runId: string;
}

/** A user-triggered cancellation is accepted only after the execution host stops the turn. */
export async function cancelAndVerifyAgent(
  client: AgentCaseClient,
  agentId: string,
  selection: AgentCaseSelection,
): Promise<AgentCaseOutcome> {
  try {
    const before = await bounded(client.fetchAgent(agentId), 10_000);
    if (before?.agent.id !== agentId || before.agent.status !== "running") {
      return {
        status: "blocked",
        code: "CANCEL_TURN_NOT_RUNNING",
        evidence: ["CASE_NOT_AUTOMATED"],
        agentId,
      };
    }
    if (!matchesSelection(before.agent, selection)) {
      return {
        status: "blocked",
        code: "CANCEL_SCOPE_UNVERIFIED",
        evidence: ["AGENT_ERROR"],
        agentId,
      };
    }
    await bounded(client.cancelAgent(agentId), 10_000);
    const finish = await bounded(client.waitForFinish(agentId, 10_000), 15_000);
    const after = await bounded(client.fetchAgent(agentId), 10_000);
    if (!finish.final || !after?.agent) {
      return {
        status: "blocked",
        code: "CANCEL_FINAL_STATE_MISSING",
        evidence: ["RESULT_MISSING"],
        agentId,
      };
    }
    if (
      finish.final.id !== agentId ||
      after.agent.id !== agentId ||
      !matchesSelection(finish.final, selection) ||
      !matchesSelection(after.agent, selection)
    ) {
      return {
        status: "blocked",
        code: "CANCEL_SCOPE_UNVERIFIED",
        evidence: ["AGENT_ERROR"],
        agentId,
      };
    }
    if (
      finish.status !== "idle" ||
      finish.final.status !== "idle" ||
      after.agent.status !== "idle"
    ) {
      return {
        status: "blocked",
        code: "CANCEL_STOP_STATE_UNVERIFIED",
        evidence: ["CASE_NOT_AUTOMATED"],
        agentId,
      };
    }
    if (finish.error) {
      return {
        status: "blocked",
        code: "CANCEL_ERROR_OBSERVED",
        evidence: ["AGENT_ERROR"],
        agentId,
      };
    }
    if (finish.lastMessage?.trim()) {
      return {
        status: "blocked",
        code: "CANCEL_ANSWER_OBSERVED",
        evidence: ["CASE_NOT_AUTOMATED"],
        agentId,
      };
    }
    return {
      status: "pass",
      code: "CANCEL_CONFIRMED",
      evidence: ["CANCEL_CONFIRMED", "EXECUTION_HOST_OBSERVED"],
      agentId,
    };
  } catch {
    return {
      status: "blocked",
      code: "CANCEL_RESULT_UNAVAILABLE",
      evidence: ["HOST_DISCONNECTED"],
      agentId,
    };
  }
}

/**
 * One bounded, read-only agent turn on an explicitly selected disposable workspace.
 * The host authorizes create/fetch/cancel. A create acknowledgement alone never passes.
 */
export async function runAgentCase(
  selection: AgentCaseSelection,
  client: AgentCaseClient,
  control: AgentCaseControl,
): Promise<AgentCaseOutcome> {
  if (!validSelection(selection) || !control.isCurrent()) {
    return {
      status: "blocked",
      code: "SELECTION_STALE",
      evidence: ["HOST_CHANGED"],
      agentId: null,
    };
  }
  if (control.signal.aborted) {
    return { status: "blocked", code: "USER_STOPPED", evidence: ["USER_STOPPED"], agentId: null };
  }
  let agentId: string | null = null;
  try {
    const created = await createBounded(
      client,
      {
        provider: selection.provider,
        model: selection.model,
        cwd: selection.cwd,
        workspaceId: selection.workspaceId,
        initialPrompt: promptForSelection(selection),
        clientMessageId: `two-machine:${control.runId}:${selection.id}`,
        confirmRemoteAgent: true,
        ...(selection.crossHostOrchestration ? { crossHostOrchestration: true as const } : {}),
      },
      control,
    );
    agentId = created.id;
    control.onAgentCreated(agentId);
    control.onStage?.("create");
    if (interrupted(control)) {
      await client.cancelAgent(agentId).catch(() => undefined);
      return { status: "blocked", code: "RUN_INTERRUPTED", evidence: ["USER_STOPPED"], agentId };
    }
    const finish = await bounded(
      client.waitForFinish(agentId, AGENT_CASE_TIMEOUT_MS),
      AGENT_CASE_TIMEOUT_MS + 10_000,
    );
    if (interrupted(control)) {
      await client.cancelAgent(agentId).catch(() => undefined);
      return { status: "blocked", code: "RUN_INTERRUPTED", evidence: ["USER_STOPPED"], agentId };
    }
    if (finish.status === "timeout") {
      await client.cancelAgent(agentId).catch(() => undefined);
      return { status: "blocked", code: "AGENT_TIMEOUT", evidence: ["TIMEOUT"], agentId };
    }
    control.onStage?.("running");
    const fetched = await bounded(client.fetchAgent(agentId), 10_000);
    control.onStage?.("fetch");
    if (!control.isCurrent()) {
      return { status: "blocked", code: "HOST_CHANGED", evidence: ["HOST_CHANGED"], agentId };
    }
    if (!completedAgent(finish, fetched, agentId, selection)) {
      return { status: "fail", code: "AGENT_SCOPE_UNVERIFIED", evidence: ["AGENT_ERROR"], agentId };
    }
    control.onStage?.("verify");
    if (selection.cancelProbe) {
      return {
        status: "blocked",
        code: "CANCEL_NOT_EXERCISED",
        evidence: ["CASE_NOT_AUTOMATED"],
        agentId,
      };
    }
    if (finish.lastMessage?.trim() !== (selection.fileChallenge?.expected ?? RESULT_MARKER)) {
      return {
        status: "fail",
        code: "RESULT_NOT_CONFIRMED",
        evidence: ["RESULT_MISSING"],
        agentId,
      };
    }
    return {
      status: "pass",
      code: "AGENT_RESULT_VERIFIED",
      evidence: [
        "AGENT_COMPLETED",
        "RESULT_MARKER_OBSERVED",
        "EXECUTION_HOST_OBSERVED",
        "PROJECT_WORKSPACE_SELECTED",
        ...(selection.modelSourceServerId ? ["MODEL_SOURCE_BINDING_OBSERVED"] : []),
        ...(selection.fileChallenge ? ["PROJECT_FILE_READ_VERIFIED"] : []),
      ],
      agentId,
    };
  } catch (error) {
    if (agentId) await bounded(client.cancelAgent(agentId), 10_000).catch(() => undefined);
    return failedRequest(error, agentId, control);
  }
}
