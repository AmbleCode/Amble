import { describe, expect, it, vi } from "vitest";
import {
  cancelAndVerifyAgent,
  runAgentCase,
  runDuplicateCase,
  AGENT_CASE_TIMEOUT_MS,
  type AgentCaseClient,
} from "./runner";
import type { AcceptanceStage } from "./model";

const selection = {
  id: "dispatch-A-to-B",
  executionServerId: "host-b",
  workspaceId: "disposable-b",
  cwd: "/approved/disposable-b",
  provider: "codex",
  model: "test-model",
};
const snapshot = {
  id: "agent-on-b",
  status: "idle",
  provider: selection.provider,
  model: selection.model,
  cwd: selection.cwd,
  workspaceId: selection.workspaceId,
};

function harness() {
  const client: AgentCaseClient = {
    createAgent: vi.fn(async () => ({ id: "agent-on-b" })),
    sendAgentMessage: vi.fn(async () => undefined),
    waitForFinish: vi.fn(async () => ({
      status: "idle",
      final: snapshot,
      error: null,
      lastMessage: "AMBLE_ACCEPTANCE_DONE",
    })),
    fetchAgent: vi.fn(async () => ({ agent: snapshot })),
    cancelAgent: vi.fn(async () => undefined),
  };
  const controller = new AbortController();
  const current = { value: true };
  const control = {
    signal: controller.signal,
    isCurrent: () => current.value,
    onAgentCreated: vi.fn(),
    onStage: undefined as ((stage: AcceptanceStage) => void) | undefined,
    runId: "unique-run",
  };
  return { client, controller, current, control };
}

describe("two-machine live agent cases", () => {
  it("passes only after result, final snapshot and fetched execution-host agent agree", async () => {
    const { client, control } = harness();
    const stages: string[] = [];
    control.onStage = (stage) => stages.push(stage);
    const result = await runAgentCase(selection, client, control);
    expect(result).toMatchObject({
      status: "pass",
      code: "AGENT_RESULT_VERIFIED",
      agentId: "agent-on-b",
    });
    expect(result.evidence).toContain("EXECUTION_HOST_OBSERVED");
    expect(client.createAgent).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: "disposable-b",
        cwd: "/approved/disposable-b",
        provider: "codex",
        model: "test-model",
        confirmRemoteAgent: true,
        clientMessageId: "two-machine:unique-run:dispatch-A-to-B",
      }),
    );
    expect(client.waitForFinish).toHaveBeenCalledWith("agent-on-b", AGENT_CASE_TIMEOUT_MS);
    expect(client.fetchAgent).toHaveBeenCalledWith("agent-on-b");
    expect(stages).toEqual(["create", "running", "fetch", "verify"]);
  });

  it("never treats dispatch acknowledgement as a result", async () => {
    const { client, control } = harness();
    client.waitForFinish = vi.fn(async () => ({
      status: "idle",
      final: snapshot,
      error: null,
      lastMessage: null,
    }));
    expect(await runAgentCase(selection, client, control)).toMatchObject({
      status: "fail",
      code: "RESULT_NOT_CONFIRMED",
    });
  });

  it("marks cross-host intent only when the execution host advertises the new policy", async () => {
    const oldHost = harness();
    await runAgentCase(selection, oldHost.client, oldHost.control);
    expect(oldHost.client.createAgent).toHaveBeenCalledWith(
      expect.not.objectContaining({ crossHostOrchestration: true }),
    );

    const newHost = harness();
    await runAgentCase(
      { ...selection, crossHostOrchestration: true },
      newHost.client,
      newHost.control,
    );
    expect(newHost.client.createAgent).toHaveBeenCalledWith(
      expect.objectContaining({ crossHostOrchestration: true }),
    );

    const duplicate = harness();
    await runDuplicateCase(
      { ...selection, id: "duplicate-A-to-B", crossHostOrchestration: true },
      duplicate.client,
      duplicate.control,
    );
    expect(duplicate.client.createAgent).toHaveBeenCalledTimes(2);
    expect(duplicate.client.createAgent).toHaveBeenCalledWith(
      expect.objectContaining({ crossHostOrchestration: true }),
    );
  });

  it("rejects a completed result from a different workspace, provider, model or cwd", async () => {
    for (const changed of [
      { workspaceId: "another-workspace" },
      { provider: "other-provider" },
      { model: "other-model" },
      { cwd: "/another/path" },
    ]) {
      const { client, control } = harness();
      client.fetchAgent = vi.fn(async () => ({ agent: { ...snapshot, ...changed } }));
      expect(await runAgentCase(selection, client, control)).toMatchObject({
        status: "fail",
        code: "AGENT_SCOPE_UNVERIFIED",
      });
    }
  });

  it("cancels a timed out agent and does not pass", async () => {
    const { client, control } = harness();
    client.waitForFinish = vi.fn(async () => ({
      status: "timeout",
      final: null,
      error: null,
      lastMessage: null,
    }));
    expect(await runAgentCase(selection, client, control)).toMatchObject({
      status: "blocked",
      code: "AGENT_TIMEOUT",
    });
    expect(client.cancelAgent).toHaveBeenCalledWith("agent-on-b");
  });

  it("offers a cancellable turn but never passes when it finishes before cancellation", async () => {
    const { client, control } = harness();
    const outcome = await runAgentCase({ ...selection, cancelProbe: true }, client, control);
    expect(outcome).toMatchObject({ status: "blocked", code: "CANCEL_NOT_EXERCISED" });
    expect(client.createAgent).toHaveBeenCalledWith(
      expect.objectContaining({
        initialPrompt: expect.stringContaining("500 short numbered lines"),
      }),
    );
  });

  it("cancels a late creation after host selection changes", async () => {
    const { client, current, control } = harness();
    client.createAgent = vi.fn(async () => {
      current.value = false;
      return { id: "agent-on-b" };
    });
    expect(await runAgentCase(selection, client, control)).toMatchObject({ status: "blocked" });
    expect(client.cancelAgent).toHaveBeenCalledWith("agent-on-b");
    expect(client.waitForFinish).not.toHaveBeenCalled();
  });

  it("reports the remote source only when the fixture maps that source", async () => {
    const { client, control } = harness();
    const result = await runAgentCase(
      { ...selection, modelSourceServerId: "host-a" },
      client,
      control,
    );
    expect(result.evidence).toContain("MODEL_SOURCE_BINDING_OBSERVED");
  });

  it("verifies an execution-host file marker returned by the remote model", async () => {
    const { client, control } = harness();
    client.waitForFinish = vi.fn(async () => ({
      status: "idle",
      final: snapshot,
      error: null,
      lastMessage: "abcDEF0123456789_123456789",
    }));
    const result = await runAgentCase(
      {
        ...selection,
        modelSourceServerId: "host-a",
        fileChallenge: {
          relativePath: "amble-acceptance.txt",
          expected: "abcDEF0123456789_123456789",
        },
      },
      client,
      control,
    );
    expect(result.status).toBe("pass");
    expect(result.evidence).toContain("PROJECT_FILE_READ_VERIFIED");
    expect(client.createAgent).toHaveBeenCalledWith(
      expect.objectContaining({
        initialPrompt: expect.not.stringContaining("abcDEF0123456789_123456789"),
      }),
    );
  });

  it("does not dispatch without a selected disposable workspace", async () => {
    const { client, control } = harness();
    expect(await runAgentCase({ ...selection, cwd: "" }, client, control)).toMatchObject({
      status: "blocked",
    });
    expect(client.createAgent).not.toHaveBeenCalled();
  });

  it("verifies duplicate protection and a single completed message", async () => {
    const { client, control } = harness();
    const outcome = await runDuplicateCase(
      { ...selection, id: "duplicate-A-to-B" },
      client,
      control,
    );
    expect(outcome).toMatchObject({ status: "pass", code: "DUPLICATE_RESULT_VERIFIED" });
    expect(client.createAgent).toHaveBeenCalledTimes(2);
    expect(client.createAgent).toHaveBeenNthCalledWith(
      1,
      expect.not.objectContaining({ initialPrompt: expect.anything() }),
    );
    expect(client.sendAgentMessage).toHaveBeenCalledTimes(1);
    expect(client.createAgent).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ idempotencyKey: "two-machine:unique-run:duplicate-A-to-B" }),
    );
  });

  it("detects a second agent for the same idempotency key and cancels both", async () => {
    const { client, control } = harness();
    let created = 0;
    client.createAgent = vi.fn(async () => ({ id: ++created === 1 ? "first" : "second" }));
    expect(
      await runDuplicateCase({ ...selection, id: "duplicate-A-to-B" }, client, control),
    ).toMatchObject({
      status: "fail",
      code: "DUPLICATE_AGENT_CREATED",
    });
    expect(client.cancelAgent).toHaveBeenCalledWith("first");
    expect(client.cancelAgent).toHaveBeenCalledWith("second");
    expect(client.sendAgentMessage).not.toHaveBeenCalled();
  });

  it("discards a duplicate result if the host changes during the final fetch", async () => {
    const { client, current, control } = harness();
    client.fetchAgent = vi.fn(async () => {
      current.value = false;
      return { agent: snapshot };
    });
    expect(
      await runDuplicateCase({ ...selection, id: "duplicate-A-to-B" }, client, control),
    ).toMatchObject({ status: "blocked", code: "RUN_INTERRUPTED" });
  });

  it("records cancellation only after a running turn becomes nonrunning", async () => {
    const { client } = harness();
    let reads = 0;
    client.fetchAgent = vi.fn(async () => ({
      agent: { ...snapshot, status: ++reads === 1 ? "running" : "idle" },
    }));
    client.waitForFinish = vi.fn(async () => ({
      status: "idle",
      final: snapshot,
      error: null,
      lastMessage: null,
    }));
    expect(await cancelAndVerifyAgent(client, "agent-on-b", selection)).toMatchObject({
      status: "pass",
      code: "CANCEL_CONFIRMED",
    });
    expect(client.cancelAgent).toHaveBeenCalledWith("agent-on-b");
  });

  it("does not count a race that returned a completed answer as cancellation", async () => {
    const { client } = harness();
    let reads = 0;
    client.fetchAgent = vi.fn(async () => ({
      agent: { ...snapshot, status: ++reads === 1 ? "running" : "idle" },
    }));
    expect(await cancelAndVerifyAgent(client, "agent-on-b", selection)).toMatchObject({
      status: "blocked",
      code: "CANCEL_ANSWER_OBSERVED",
    });
  });

  it("distinguishes a missing final state from an agent that never stopped", async () => {
    const { client } = harness();
    client.fetchAgent = vi.fn(async () => ({ agent: { ...snapshot, status: "running" } }));
    client.waitForFinish = vi.fn(async () => ({
      status: "idle",
      final: null,
      error: null,
      lastMessage: null,
    }));
    expect(await cancelAndVerifyAgent(client, "agent-on-b", selection)).toMatchObject({
      status: "blocked",
      code: "CANCEL_FINAL_STATE_MISSING",
      evidence: ["RESULT_MISSING"],
    });

    let reads = 0;
    client.fetchAgent = vi.fn(async () => ({
      agent: { ...snapshot, status: ++reads === 1 ? "running" : "idle" },
    }));
    client.waitForFinish = vi.fn(async () => ({
      status: "idle",
      final: { ...snapshot, status: "running" },
      error: null,
      lastMessage: null,
    }));
    expect(await cancelAndVerifyAgent(client, "agent-on-b", selection)).toMatchObject({
      status: "blocked",
      code: "CANCEL_STOP_STATE_UNVERIFIED",
    });
  });

  it("keeps a canceled turn with an error blocked without exporting its raw text", async () => {
    const { client } = harness();
    let reads = 0;
    client.fetchAgent = vi.fn(async () => ({
      agent: { ...snapshot, status: ++reads === 1 ? "running" : "idle" },
    }));
    client.waitForFinish = vi.fn(async () => ({
      status: "idle",
      final: snapshot,
      error: "private provider detail",
      lastMessage: null,
    }));
    const result = await cancelAndVerifyAgent(client, "agent-on-b", selection);
    expect(result).toMatchObject({ status: "blocked", code: "CANCEL_ERROR_OBSERVED" });
    expect(JSON.stringify(result)).not.toContain("private provider detail");
  });

  it("refuses a cancellation pass when the running agent belongs to another workspace", async () => {
    const { client } = harness();
    client.fetchAgent = vi.fn(async () => ({
      agent: { ...snapshot, status: "running", workspaceId: "another-workspace" },
    }));
    expect(await cancelAndVerifyAgent(client, "agent-on-b", selection)).toMatchObject({
      status: "blocked",
      code: "CANCEL_SCOPE_UNVERIFIED",
    });
    expect(client.cancelAgent).not.toHaveBeenCalled();
  });
});
