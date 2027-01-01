import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { createTestLogger } from "../../test-utils/test-logger.js";
import {
  HostImageValidator,
  InputImageStaging,
} from "../../features/file-previews/image-input/index.js";
import { AgentManager } from "./agent-manager.js";
import { AgentStorage } from "./agent-storage.js";
import { ensureAgentLoaded } from "./agent-loading.js";
import { prepareAgentMessage } from "./agent-messages/index.js";
import type {
  AgentClient,
  AgentSession,
  AgentSessionConfig,
  AgentStreamEvent,
  AgentPromptInput,
  AgentRunOptions,
  AgentPersistenceHandle,
} from "./agent-sdk-types.js";
import { createTempDirSync, removeTempDirSync } from "../../test-utils/temp-dir.js";

const capabilities = {
  supportsStreaming: true,
  supportsSessionPersistence: true,
  supportsDynamicModes: false,
  supportsMcpServers: false,
  supportsReasoningStream: true,
  supportsToolInvocations: true,
};
type Behavior = "start" | "stream" | "partial" | "success" | "hold";
function gate() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

async function fixture(
  behaviors: Behavior[] = ["start", "success"],
  extra: {
    credentialPoolBridge?: ConstructorParameters<typeof AgentManager>[0]["credentialPoolBridge"];
  } = {},
) {
  const cwd = createTempDirSync("amble-account-continuation-", { cleanup: "manual" });
  const logger = createTestLogger();
  const storage = new AgentStorage(join(cwd, "agents"), logger);
  const starts: { provider: string; prompt: AgentPromptInput; options?: AgentRunOptions }[] = [];
  const order: string[] = [];
  const resumes: { provider: string; handle: AgentPersistenceHandle }[] = [];
  const sessions: Session[] = [];
  const steers: { provider: string; prompt: AgentPromptInput }[] = [];
  let failure = "usage_limit_reached";
  let failureDiagnostic: string | undefined;
  let resumeHook: (() => Promise<void>) | undefined;
  let echoPrompts = false;
  class Session implements AgentSession {
    readonly capabilities = capabilities;
    readonly listeners = new Set<(event: AgentStreamEvent) => void>();
    readonly id: string;
    turnId?: string;
    getIdleRuntimeReleaseSafety?: AgentSession["getIdleRuntimeReleaseSafety"];
    getAccountFailoverTurnSafety?: AgentSession["getAccountFailoverTurnSafety"];
    constructor(
      readonly provider: string,
      readonly config: AgentSessionConfig,
      id?: string,
    ) {
      this.id = id ?? randomUUID();
      sessions.push(this);
    }
    async run(): Promise<never> {
      throw new Error("Use manager");
    }
    async startTurn(prompt: AgentPromptInput, options?: AgentRunOptions) {
      starts.push({ provider: this.provider, prompt, options });
      order.push(`start:${this.provider}`);
      const behavior = behaviors[Number(this.provider.slice(1))] ?? "success";
      if (behavior === "start") throw new Error(failure);
      const turnId = (this.turnId = randomUUID());
      setTimeout(() => {
        this.emit({ type: "turn_started", provider: this.provider, turnId });
        if (echoPrompts)
          this.emit({
            type: "timeline",
            provider: this.provider,
            turnId,
            item: {
              type: "user_message",
              messageId: `echo-${this.provider}`,
              ...(options?.clientMessageId ? { clientMessageId: options.clientMessageId } : {}),
              text:
                typeof prompt === "string"
                  ? prompt
                  : prompt.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("\n"),
            },
          });
        if (behavior === "hold") return;
        if (behavior === "partial") {
          this.emit({
            type: "timeline",
            provider: this.provider,
            turnId,
            item: { type: "assistant_message", text: "Created the first file." },
          });
          this.emit({
            type: "timeline",
            provider: this.provider,
            turnId,
            item: {
              type: "tool_call",
              callId: "write-file",
              name: "write_file",
              status: "completed",
              error: null,
              input: { path: "file" },
              detail: { type: "write", filePath: "file", content: "created" },
            },
          });
        }
        this.emit(
          behavior === "success"
            ? { type: "turn_completed", provider: this.provider, turnId }
            : {
                type: "turn_failed",
                provider: this.provider,
                turnId,
                error: failure,
                ...(failureDiagnostic ? { diagnostic: failureDiagnostic } : {}),
              },
        );
      }, 0);
      return { turnId };
    }
    async steerActiveTurn(prompt: AgentPromptInput) {
      steers.push({ provider: this.provider, prompt });
      return { status: "accepted" as const };
    }
    emit(event: AgentStreamEvent) {
      for (const cb of this.listeners) cb(event);
    }
    subscribe(cb: (event: AgentStreamEvent) => void) {
      this.listeners.add(cb);
      return () => this.listeners.delete(cb);
    }
    async *streamHistory(): AsyncGenerator<AgentStreamEvent> {}
    async getRuntimeInfo() {
      return { provider: this.provider, sessionId: this.id, model: this.config.model };
    }
    async getAvailableModes() {
      return [];
    }
    async getCurrentMode() {
      return null;
    }
    async setMode() {}
    getPendingPermissions() {
      return [];
    }
    async respondToPermission() {}
    describePersistence() {
      return { provider: this.provider, sessionId: this.id };
    }
    async interrupt() {
      this.emit({
        type: "turn_canceled",
        provider: this.provider,
        turnId: this.turnId,
        reason: "interrupted",
      });
    }
    async close() {
      order.push(`close:${this.provider}`);
    }
  }
  const clients = Object.fromEntries(
    behaviors.map((_, i) => {
      const provider = `p${i}`;
      const client: AgentClient = {
        provider,
        capabilities,
        async isAvailable() {
          return true;
        },
        async fetchCatalog() {
          return { models: [], modes: [] };
        },
        async createSession(config) {
          order.push(`create:${provider}`);
          if (provider !== "p0") await resumeHook?.();
          return new Session(provider, config);
        },
        async resumeSession(handle, config) {
          resumes.push({ provider, handle });
          order.push(`resume:${provider}`);
          await resumeHook?.();
          return new Session(provider, { provider, cwd, ...config }, handle.sessionId);
        },
      };
      return [provider, client];
    }),
  );
  const providerDefinitions = Object.fromEntries(
    behaviors.map((_, i) => [
      `p${i}`,
      {
        enabled: true,
        label: `Account ${i}`,
        directKeySource: "codex",
      },
    ]),
  );
  const manager = new AgentManager({
    clients,
    providerDefinitions,
    registry: storage,
    logger,
    ...extra,
    imageValidator: new HostImageValidator({ validate: async () => {} }),
    imageInputStaging: new InputImageStaging({
      files: {
        initialize: async () => {},
        createRequest: () => ({ materialize: () => ({ path: "fixture.png" }), dispose() {} }),
        dispose() {},
      },
    }),
  });
  const agent = await manager.createAgent(
    { provider: "p0", cwd, model: "model", thinkingOptionId: "xhigh" },
    undefined,
    { workspaceId: undefined },
  );
  await manager.setAutoKeyFailover(agent.id, true);
  onTestFinished(async () => {
    manager.prepareForShutdown();
    if (manager.getAgent(agent.id)) await manager.closeAgent(agent.id);
    await manager.flushForShutdown();
    await storage.flush();
    removeTempDirSync(cwd);
  });
  return {
    manager,
    storage,
    logger,
    agent,
    starts,
    resumes,
    order,
    sessions,
    steers,
    clients,
    providerDefinitions,
    enablePromptEchoes() {
      echoPrompts = true;
    },
    setFailure(value: string) {
      failure = value;
    },
    setFailureDiagnostic(value: string) {
      failureDiagnostic = value;
    },
    setResumeHook(hook: () => Promise<void>) {
      resumeHook = hook;
    },
  };
}

test.each(["start", "stream", "partial"] as const)(
  "continues a %s failure with retained history, authority, options and one canonical human message",
  async (stage) => {
    const f = await fixture([stage, "success"]);
    const assertCanRun = vi.fn();
    const assertAdmissionCurrent = vi.fn(async () => {});
    const prompt: AgentPromptInput = [
      { type: "text", text: "Finish my task" },
      { type: "text", mimeType: "text/plain", title: "Original attachment", text: "Do this too" },
    ];
    await f.manager.runAgent(f.agent.id, prompt, {
      clientMessageId: "human-message",
      taskMode: "plan",
      maxThinkingTokens: 1234,
      outputSchema: { type: "object" },
      assertCanRun,
      assertAdmissionCurrent,
    });
    expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1"]);
    expect(f.starts[1].prompt).toEqual(prompt);
    expect(f.sessions[1].config.daemonAppendSystemPrompt).toContain(
      "do not repeat completed side effects",
    );
    expect(f.starts[1].options).toMatchObject({
      taskMode: "plan",
      maxThinkingTokens: 1234,
      outputSchema: { type: "object" },
    });
    expect(assertCanRun.mock.calls.length).toBeGreaterThan(4);
    expect(assertAdmissionCurrent.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(f.resumes).toEqual([]);
    expect(f.sessions[1].id).not.toBe(f.sessions[0].id);
    expect(f.order.indexOf("close:p0")).toBeLessThan(f.order.indexOf("create:p1"));
    expect(f.sessions[1].config.daemonAppendSystemPrompt).toContain("<lyre_account_fork_context>");
    expect(f.sessions[1].config.daemonAppendSystemPrompt).toContain("Finish my task");
    if (stage === "partial")
      expect(f.sessions[1].config.daemonAppendSystemPrompt).toContain("Created the first file.");
    expect(f.manager.getAgent(f.agent.id)?.id).toBe(f.agent.id);
    expect(f.manager.getAgent(f.agent.id)?.config.thinkingOptionId).toBe("xhigh");
    const history = await f.manager.getTimeline(f.agent.id);
    expect(history.filter((item) => item.type === "user_message")).toHaveLength(1);
    expect(JSON.stringify(history)).not.toContain("Amble switched the account after");
    expect(history).toContainEqual({
      type: "notification",
      level: "info",
      message:
        "Switched to “Account 1”. Continuing the interrupted request. The native session, its cache, provider subagents and in-flight tool state were replaced; older history is still saved in this chat.",
    });
    if (stage === "partial")
      expect(history).toContainEqual(
        expect.objectContaining({ type: "assistant_message", text: "Created the first file." }),
      );
    expect(JSON.stringify(history)).not.toContain("Please retry your last message");
  },
);

test.each(["start", "stream"] as const)(
  "a recovered agent notification after %s failure stays a delivery, without a recovery user message",
  async (stage) => {
    const f = await fixture([stage, "success"]);
    f.enablePromptEchoes();
    const { prompt } = prepareAgentMessage(
      "The fix is ready for validation.",
      {
        kind: "agent-notification",
        agentId: "child-agent",
        title: "Local models guide",
        event: "errored",
      },
      "child-result",
    );
    await f.manager.runAgent(f.agent.id, prompt);
    expect(f.starts[1].prompt).toEqual(prompt);
    const history = await f.manager.getTimeline(f.agent.id);
    expect(history.filter((item) => item.type === "user_message")).toEqual([]);
    expect(history).toContainEqual(
      expect.objectContaining({
        type: "tool_call",
        // The daemon reports a delivered notification as a completed plain-text tool call named
        // for its event.
        name: "agent_errored",
        detail: expect.objectContaining({ text: "The fix is ready for validation." }),
      }),
    );
    expect(history).toContainEqual({
      type: "notification",
      level: "info",
      message:
        "Switched to “Account 1”. Continuing the interrupted request. The native session, its cache, provider subagents and in-flight tool state were replaced; older history is still saved in this chat.",
    });
  },
);

test("a recovered human request keeps its submitted identity through provider echoes", async () => {
  const f = await fixture(["stream", "success"]);
  f.enablePromptEchoes();
  const { prompt } = prepareAgentMessage("Keep my original request.", undefined, "human-message");
  await f.manager.runAgent(f.agent.id, prompt, { clientMessageId: "human-message" });
  expect(f.starts[1].prompt).toEqual(prompt);
  expect(
    (await f.manager.getTimeline(f.agent.id)).filter((item) => item.type === "user_message"),
  ).toEqual([
    expect.objectContaining({
      text: "Keep my original request.",
      clientMessageId: "human-message",
    }),
  ]);
});

test("attempts each ordered eligible connection once and stops on exhaustion", async () => {
  const f = await fixture(["stream", "start", "stream", "success"]);
  f.providerDefinitions.p3.enabled = false;
  f.manager.updateProviderRegistry({
    clients: f.clients,
    providerDefinitions: f.providerDefinitions,
  });
  await f.manager.setLabels(f.agent.id, {
    "amble.keys.order": JSON.stringify(["p0", "p2", "p1", "p3"]),
  });
  await expect(f.manager.runAgent(f.agent.id, "Finish")).rejects.toThrow("usage_limit_reached");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p2", "p1"]);
  expect(JSON.stringify(await f.manager.getTimeline(f.agent.id))).toContain(
    "AGENT_KEY_FAILOVER_NO_KEY",
  );
  // Exhaustion keeps its warning; each banner matches an actual replacement and no recovery text is saved.
  const history = JSON.stringify(await f.manager.getTimeline(f.agent.id));
  expect(history.match(/Switched to /g)).toHaveLength(f.starts.length - 1);
  expect(history).not.toContain("Amble switched the account after");
  for (const start of f.starts.slice(1)) expect(start.prompt).toBe("Finish");
});

test("continues when the quota cause is only in the failure diagnostic", async () => {
  const f = await fixture(["stream", "success"]);
  f.setFailure("Claude stopped unexpectedly (exit code 0).");
  f.setFailureDiagnostic(
    "LYRE_CLAUDE_ACCOUNT_UNAVAILABLE: usage limit reached or account authentication required; no model execution.",
  );
  await f.manager.runAgent(f.agent.id, "Finish");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1"]);
});

test("continues when a process-exit error carries the quota cause in its diagnostic", async () => {
  const f = await fixture(["stream", "success"]);
  f.setFailure("Claude Code process exited with code 1");
  f.setFailureDiagnostic("usage limit reached");
  await f.manager.runAgent(f.agent.id, "Finish");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1"]);
});

test.each([
  ["Claude stopped unexpectedly (exit code 0).", "529 overloaded_error"],
  ["Claude stopped unexpectedly (exit code 0).", "model_not_found"],
  ["The tool call failed.", "usage limit reached"],
])("failure %s with diagnostic %s never switches accounts", async (error, diagnostic) => {
  const f = await fixture(["stream", "success"]);
  f.setFailure(error);
  f.setFailureDiagnostic(diagnostic);
  await expect(f.manager.runAgent(f.agent.id, "Finish")).rejects.toThrow(error);
  expect(f.starts.map((s) => s.provider)).toEqual(["p0"]);
});

test.each([false, undefined])(
  "disabled or absent host opt-in (%s) leaves the failure for manual recovery",
  async (enabled) => {
    const f = await fixture();
    if (enabled === false) await f.manager.setAutoKeyFailover(f.agent.id, false);
    else await f.manager.setLabels(f.agent.id, { "amble.keys.autoFailover": "" });
    await expect(f.manager.runAgent(f.agent.id, "Finish")).rejects.toThrow("usage_limit_reached");
    expect(f.starts.map((s) => s.provider)).toEqual(["p0"]);
    expect(f.resumes).toEqual([]);
  },
);

test.each(["network disconnected", "invalid tool argument", "agent_request_outcome_unknown"])(
  "does not continue unrelated failure %s",
  async (error) => {
    const f = await fixture();
    f.setFailure(error);
    await expect(f.manager.runAgent(f.agent.id, "Finish")).rejects.toThrow(error);
    expect(f.resumes).toEqual([]);
  },
);

test("host authorization failures cannot trigger continuation even with a provider-like code", async () => {
  const f = await fixture();
  await expect(
    f.manager.runAgent(f.agent.id, "Finish", {
      assertCanRun() {
        throw new Error("403 forbidden");
      },
    }),
  ).rejects.toThrow("403 forbidden");
  expect(f.starts).toEqual([]);
  expect(f.resumes).toEqual([]);
});

test.each(["stop", "close", "archive", "disable", "shutdown", "revoke", "new-input"] as const)(
  "%s while native replacement is pending prevents stale continuation",
  async (action) => {
    const f = await fixture();
    const entered = gate(),
      release = gate();
    f.setResumeHook(async () => {
      entered.resolve();
      await release.promise;
    });
    let permitted = true;
    const run = f.manager.runAgent(f.agent.id, "Old task", {
      assertCanRun() {
        if (!permitted) throw new Error("host_denied");
      },
    });
    void run.catch(() => {});
    await entered.promise;
    let pending: Promise<unknown> | undefined;
    if (action === "stop") pending = f.manager.cancelAgentRun(f.agent.id);
    if (action === "close") pending = f.manager.closeAgent(f.agent.id);
    if (action === "archive") pending = f.manager.archiveAgent(f.agent.id);
    if (action === "disable") pending = f.manager.setAutoKeyFailover(f.agent.id, false);
    if (action === "shutdown") f.manager.prepareForShutdown();
    if (action === "revoke") permitted = false;
    if (action === "new-input") pending = f.manager.runAgent(f.agent.id, "New task");
    void pending?.catch(() => {});
    release.resolve();
    const outcomes = await Promise.allSettled([run, pending]);
    expect(f.starts.filter((s) => s.provider === "p1").map((s) => s.prompt)).toEqual(
      action === "new-input" ? ["New task"] : [],
    );
    if (
      action === "new-input" ||
      action === "disable" ||
      action === "archive" ||
      action === "close" ||
      action === "stop"
    )
      expect(outcomes[1].status).toBe("fulfilled");
  },
);

test("a replacement resume failure retains the original saved context and redacted recovery", async () => {
  const f = await fixture();
  f.setResumeHook(async () => {
    throw new Error("secret-token private-path");
  });
  await expect(f.manager.runAgent(f.agent.id, "Finish")).rejects.toThrow("usage_limit_reached");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0"]);
  f.setResumeHook(async () => {});
  const restored = await ensureAgentLoaded(f.agent.id, {
    agentManager: f.manager,
    agentStorage: f.storage,
    logger: f.logger,
  });
  expect(restored.provider).toBe("p0");
  const history = JSON.stringify(await f.manager.getTimeline(f.agent.id));
  expect(history).toContain("AGENT_KEY_FAILOVER_FAILED");
  expect(history).not.toContain("secret-token");
});

test("host callbacks can inspect the closed target identity before native resume and deny its model grant", async () => {
  const f = await fixture();
  const observed: string[] = [];
  await expect(
    f.manager.runAgent(f.agent.id, "Finish", {
      assertCanRun() {
        const current = f.manager.getAgent(f.agent.id);
        if (!current) throw new Error("missing_host_identity");
        observed.push(current.provider);
        expect(current.cwd).toBe(f.agent.cwd);
        if (current.provider === "p1") {
          expect(current.session).toBeNull();
          throw new Error("model_grant_denied");
        }
      },
    }),
  ).rejects.toThrow("usage_limit_reached");
  expect(observed).toContain("p1");
  expect(f.resumes).toEqual([]);
  expect(f.starts.map((s) => s.provider)).toEqual(["p0"]);
});

test("live host callbacks retain an identity at every continuation fence", async () => {
  const f = await fixture();
  const observed = new Set<string>();
  await f.manager.runAgent(f.agent.id, "Finish", {
    assertCanRun() {
      const current = f.manager.getAgent(f.agent.id);
      if (!current) throw new Error("missing_host_identity");
      observed.add(current.provider);
    },
    async assertAdmissionCurrent() {
      if (!f.manager.getAgent(f.agent.id)) throw new Error("missing_host_identity");
    },
  });
  expect([...observed]).toEqual(["p0", "p1"]);
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1"]);
});

test("image bytes are retained for each replacement", async () => {
  const f = await fixture();
  const image = {
    type: "image" as const,
    mimeType: "image/png",
    data: "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nAXBAQEAAAjDIKI9ms0niOTQKg9AGAe6dfu8vgAAAABJRU5ErkJggg==",
  };
  await expect(
    f.manager.runAgent(f.agent.id, [{ type: "text", text: "Use the image" }, image]),
  ).resolves.toBeDefined();
  expect(f.starts).toHaveLength(2);
  for (const start of f.starts) expect(start.prompt).toContainEqual(image);
});

test("send acknowledgement waits through a rejected start instead of inviting a duplicate retry", async () => {
  const f = await fixture();
  const entered = gate(),
    release = gate();
  f.setResumeHook(async () => {
    entered.resolve();
    await release.promise;
  });
  const run = f.manager.runAgent(f.agent.id, "Finish", { clientMessageId: "original-send" });
  let acknowledged = false;
  const accepted = f.manager.waitForAgentRunStart(f.agent.id).then(() => {
    acknowledged = true;
    return undefined;
  });
  void accepted.catch(() => {});
  await entered.promise;
  expect(acknowledged).toBe(false);
  release.resolve();
  await accepted;
  await run;
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1"]);
});

test("send acknowledgement rejects after all alternatives fail", async () => {
  const f = await fixture(["start", "start"]);
  const run = f.manager.runAgent(f.agent.id, "Finish");
  const accepted = f.manager.waitForAgentRunStart(f.agent.id);
  await Promise.all([
    expect(run).rejects.toThrow("usage_limit_reached"),
    expect(accepted).rejects.toThrow("usage_limit_reached"),
  ]);
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1"]);
});

test.each([{ members: [] }, { members: ["p0"] }])(
  "an explicit membership $members cannot reach excluded connections",
  async ({ members }) => {
    const f = await fixture();
    await f.manager.setLabels(f.agent.id, {
      "amble.keys.selection": JSON.stringify({ codex: members }),
    });
    await expect(f.manager.runAgent(f.agent.id, "Finish")).rejects.toThrow("usage_limit_reached");
    expect(f.resumes).toEqual([]);
  },
);

test("a combined list naming only removed connections falls back to the real pool", async () => {
  const f = await fixture();
  // setLabels reconciles the two lists; an older host or a removed connection leaves them apart.
  const raw = f.manager as unknown as {
    writeLabels(id: string, patch: Record<string, string>): Promise<unknown>;
  };
  await raw.writeLabels(f.agent.id, {
    "amble.keys.selection": JSON.stringify({
      "connections:codex": ["removed-1", "removed-2"],
      codex: ["p0", "p1"],
    }),
  });
  await f.manager.runAgent(f.agent.id, "Finish");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1"]);
});

test("native home aliases count as one attempt across the whole request", async () => {
  const f = await fixture(["start", "start", "success"]);
  f.manager.updateProviderRegistry({
    clients: f.clients,
    providerDefinitions: {
      p0: { enabled: true, cliAccountSource: "codex", cliAccountKey: "a".repeat(64) },
      p1: { enabled: true, cliAccountSource: "codex", cliAccountKey: "b".repeat(64) },
      p2: { enabled: true, cliAccountSource: "codex", cliAccountKey: "b".repeat(64) },
    },
  });
  await expect(f.manager.runAgent(f.agent.id, "Finish")).rejects.toThrow("usage_limit_reached");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1"]);
});

test("a provider copy that is not signed in is never switched to", async () => {
  const f = await fixture(["start", "success", "success"]);
  f.manager.updateProviderRegistry({
    clients: f.clients,
    providerDefinitions: {
      p0: { enabled: true, cliAccountSource: "codex", cliAccountKey: "a".repeat(64) },
      p1: {
        enabled: true,
        cliAccountSource: "codex",
        cliAccountKey: "b".repeat(64),
        signedIn: () => false,
      },
      p2: {
        enabled: true,
        cliAccountSource: "codex",
        cliAccountKey: "c".repeat(64),
        signedIn: () => true,
      },
    },
  });
  await f.manager.runAgent(f.agent.id, "Finish");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p2"]);
});

test("provider-owned background work prevents automatic runtime replacement", async () => {
  const f = await fixture();
  f.sessions[0].getIdleRuntimeReleaseSafety = async () => "busy";
  await expect(f.manager.runAgent(f.agent.id, "Finish")).rejects.toThrow("usage_limit_reached");
  expect(f.resumes).toEqual([]);
});

test("background work on the exhausted account does not block replacement once the turn ended", async () => {
  const f = await fixture();
  f.sessions[0].getIdleRuntimeReleaseSafety = async () => "busy";
  f.sessions[0].getAccountFailoverTurnSafety = async () => "safe";
  await f.manager.runAgent(f.agent.id, "Finish");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1"]);
});

test("subagents stranded on the exhausted account do not block automatic replacement", async () => {
  const f = await fixture();
  f.sessions[0].emit({
    type: "provider_subagent",
    provider: "p0",
    event: { type: "upsert", id: "stranded-child", title: "Stranded child", status: "running" },
  });
  await vi.waitFor(async () =>
    expect(await f.manager.listProviderSubagents(f.agent.id)).toHaveLength(1),
  );
  await f.manager.runAgent(f.agent.id, "Finish");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1"]);
  expect(await f.manager.listProviderSubagents(f.agent.id)).toEqual([
    expect.objectContaining({ id: "stranded-child", status: "canceled" }),
  ]);
});

test("the failed turn winding down does not block automatic replacement", async () => {
  const f = await fixture();
  let polls = 0;
  f.sessions[0].getIdleRuntimeReleaseSafety = async () => (++polls <= 2 ? "busy" : "safe");
  await f.manager.runAgent(f.agent.id, "Finish");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1"]);
});

test("manual account changes fork in place, survive reopen and replace prior Fork context", async () => {
  const f = await fixture(["success", "success"]);
  await f.manager.appendTimelineItem(f.agent.id, {
    type: "user_message",
    text: "Keep the original requirement.",
  });
  await f.manager.appendTimelineItem(f.agent.id, {
    type: "assistant_message",
    text: "Step one is complete.",
  });
  const oldNativeId = f.agent.persistence?.sessionId;
  const epoch = f.manager.fetchTimeline(f.agent.id).epoch;
  await f.manager.switchAgentDirectKey(f.agent.id, "p1", "model");
  expect(f.starts).toEqual([]);
  expect(f.resumes).toEqual([]);
  expect(f.manager.getAgent(f.agent.id)?.persistence?.sessionId).not.toBe(oldNativeId);
  expect(f.manager.fetchTimeline(f.agent.id).epoch).toBe(epoch);
  expect(f.sessions[1].config.daemonAppendSystemPrompt).toContain("Step one is complete.");
  expect(f.sessions[1].config.daemonAppendSystemPrompt).toContain("Keep the original requirement.");
  await f.manager.closeAgent(f.agent.id);
  await ensureAgentLoaded(f.agent.id, {
    agentManager: f.manager,
    agentStorage: f.storage,
    logger: f.logger,
  });
  expect(f.sessions.at(-1)?.config.daemonAppendSystemPrompt).toContain(
    "Keep the original requirement.",
  );
  await f.manager.appendTimelineItem(f.agent.id, {
    type: "user_message",
    text: "Newest requirement after reopen.",
  });
  await f.manager.switchAgentDirectKey(f.agent.id, "p0", "model");
  const latest = f.sessions.at(-1)!.config;
  expect(latest.daemonAppendSystemPrompt).toContain("Newest requirement after reopen.");
  expect(latest.daemonAppendSystemPrompt!.match(/<lyre_account_fork_context>/g)).toHaveLength(1);
  expect(f.manager.getAgent(f.agent.id)?.persistence?.sessionId).not.toBe(oldNativeId);
  expect(
    (await f.manager.getTimeline(f.agent.id)).filter((item) => item.type === "user_message"),
  ).toHaveLength(2);
});

test("forking hydrates native history when the agent has no owned timeline", async () => {
  const f = await fixture(["success", "success"]);
  // ADR-0413: history lives in the owned timeline. A legacy registration without one is
  // hydrated from its provider before the fork closes the only reader.
  const timeline = (
    f.manager as unknown as {
      timeline: { delete(scope: { agentId: string }): Promise<void> };
    }
  ).timeline;
  await timeline.delete({ agentId: f.agent.id });
  const closes = f.order.filter((entry) => entry === "close:p0").length;
  f.sessions.at(-1)!.streamHistory = async function* () {
    expect(f.order.filter((entry) => entry === "close:p0")).toHaveLength(closes);
    yield {
      type: "timeline",
      provider: "p0",
      item: { type: "user_message", text: "Previously unread native history." },
    };
  };
  await f.manager.switchAgentDirectKey(f.agent.id, "p1", "model");
  expect(f.sessions.at(-1)!.config.daemonAppendSystemPrompt).toContain(
    "Previously unread native history.",
  );
});

test("billing exhaustion switches to a funded connection without copying provider text", async () => {
  const f = await fixture();
  f.setFailure('{"error":{"message":"Insufficient credits","code":402}} sk-or-v1-fixture-secret');
  await f.manager.runAgent(f.agent.id, "Finish");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1"]);
  const notices = (await f.manager.getTimeline(f.agent.id))
    .flatMap((item) => (item.type === "notification" ? [item.message] : []))
    .join("\n");
  expect(notices).toContain("has no remaining credits");
  expect(notices).not.toContain("sk-or-v1-fixture-secret");
  expect(notices).not.toContain("Insufficient credits");
});

test("each connection's first 429 retries it once and the second rotates", async () => {
  const f = await fixture(["stream", "stream", "success"]);
  f.setFailure("429 Too Many Requests");
  await f.manager.runAgent(f.agent.id, "Finish");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p0", "p1", "p1", "p2"]);
  for (const start of f.starts) expect(start.prompt).toBe("Finish");
});

test("a quota-shaped limit rotates immediately instead of retrying the same connection", async () => {
  const f = await fixture(["stream", "success"]);
  f.setFailure("usage_limit_reached");
  await f.manager.runAgent(f.agent.id, "Finish");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1"]);
});

test("aggregator upstream throttling does not rotate to another saved key", async () => {
  const f = await fixture(["stream", "success"]);
  f.setFailure("Provider returned error 429: model is temporarily rate-limited upstream");
  await expect(f.manager.runAgent(f.agent.id, "Finish")).rejects.toThrow();
  expect(f.starts.map((s) => s.provider)).toEqual(["p0"]);
});

function pooledBridge(refreshResult: boolean) {
  const refreshed: string[] = [];
  const benches: string[] = [];
  return {
    refreshed,
    benches,
    bridge: {
      refresh: async (id: string) => {
        refreshed.push(id);
        return refreshResult;
      },
      recordBench: (id: string) => {
        benches.push(id);
      },
    },
  };
}

const POOLED_HOMES = {
  p0: { enabled: true, cliAccountSource: "codex" as const, cliAccountKey: "a".repeat(64) },
  p1: { enabled: true, cliAccountSource: "codex" as const, cliAccountKey: "b".repeat(64) },
  p2: { enabled: true, cliAccountSource: "codex" as const, cliAccountKey: "c".repeat(64) },
};

test("a 401 on a pooled login refreshes it and retries once before rotating", async () => {
  const pool = pooledBridge(true);
  const f = await fixture(["stream", "stream", "success"], { credentialPoolBridge: pool.bridge });
  f.manager.updateProviderRegistry({ clients: f.clients, providerDefinitions: POOLED_HOMES });
  f.setFailure("401 unauthorized");
  await f.manager.runAgent(f.agent.id, "Finish");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p0", "p1", "p1", "p2"]);
  expect(pool.refreshed).toEqual(["p0", "p1"]);
  // Only the second failure on each connection benches it.
  expect(pool.benches).toEqual(["p0", "p1"]);
});

test("a failed pool refresh rotates at once and persists the bench", async () => {
  const pool = pooledBridge(false);
  const f = await fixture(["stream", "stream", "success"], { credentialPoolBridge: pool.bridge });
  f.manager.updateProviderRegistry({ clients: f.clients, providerDefinitions: POOLED_HOMES });
  f.setFailure("401 unauthorized");
  await f.manager.runAgent(f.agent.id, "Finish");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1", "p2"]);
  expect(pool.benches).toEqual(["p0", "p1"]);
});

test("a revoked grant is reported to the pool as dead", async () => {
  const benches: Array<{ id: string; status: string }> = [];
  const f = await fixture(["stream", "success"], {
    credentialPoolBridge: {
      refresh: async () => false,
      recordBench: (id, bench) => {
        benches.push({ id, status: bench.status });
      },
    },
  });
  f.manager.updateProviderRegistry({ clients: f.clients, providerDefinitions: POOLED_HOMES });
  f.setFailure("invalid_grant: refresh_token_reused");
  await f.manager.runAgent(f.agent.id, "Finish");
  expect(benches).toEqual([{ id: "p0", status: "dead" }]);
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1"]);
});

test("an Anthropic generic 429 benches only the model on a pooled login", async () => {
  const benches: Array<{ id: string; scope: string; model?: string }> = [];
  const f = await fixture(["stream", "stream", "success"], {
    credentialPoolBridge: {
      refresh: async () => false,
      service: () => "anthropic",
      recordBench: (id, bench, model) => {
        benches.push({ id, scope: bench.scope, model });
      },
    },
  });
  f.setFailure("429 rate_limit_error");
  await f.manager.runAgent(f.agent.id, "Finish");
  // One same-connection retry first, then only the model is benched and the chat moves on.
  expect(benches[0]).toEqual({ id: "p0", scope: "model", model: "model" });
});

test("new authentication wording reaches the same failover path", async () => {
  const f = await fixture();
  f.setFailure("API key not valid. Please pass a valid API key. sk-live-fixture-secret");
  await f.manager.runAgent(f.agent.id, "Finish");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1"]);
  const notices = (await f.manager.getTimeline(f.agent.id))
    .flatMap((item) => (item.type === "notification" ? [item.message] : []))
    .join("\n");
  expect(notices).not.toContain("sk-live-fixture-secret");
});

test.each([
  "This API key has expired. Create a new API key in OpenCode Console",
  '{"name":"APIError","data":{"statusCode":401,"message":"This API key has expired","responseBody":"api_key_expired"}}',
])("an expired OpenCode key (%s) fails over to the next saved key", async (failure) => {
  const f = await fixture();
  f.setFailure(failure);
  await f.manager.runAgent(f.agent.id, "Finish");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1"]);
});

test("an OpenCode server crash carrying an expired-key cause fails over; a bare crash does not", async () => {
  const f = await fixture(["stream", "success"]);
  f.setFailure("OpenCode server exited with code 1");
  f.setFailureDiagnostic("401 This API key has expired. Create a new API key in OpenCode Console");
  await f.manager.runAgent(f.agent.id, "Finish");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1"]);
  const g = await fixture(["stream", "success"]);
  g.setFailure("OpenCode server exited with code 1");
  await expect(g.manager.runAgent(g.agent.id, "Finish")).rejects.toThrow("exited with code 1");
  expect(g.starts.map((s) => s.provider)).toEqual(["p0"]);
});

test.each([
  "529 overloaded_error",
  "The model is overloaded. Please try again later.",
  "model_not_found",
])("provider-wide or model failure %s never switches accounts", async (failure) => {
  const f = await fixture();
  f.setFailure(failure);
  await expect(f.manager.runAgent(f.agent.id, "Finish")).rejects.toThrow(failure);
  expect(f.starts.map((s) => s.provider)).toEqual(["p0"]);
  expect(f.resumes).toEqual([]);
});

test("reports a provider reset only when the failure text contains one", async () => {
  const f = await fixture(["start"]);
  f.setFailure("You've hit your limit - resets in 30m");
  await expect(f.manager.runAgent(f.agent.id, "Finish")).rejects.toThrow("resets in 30m");
  const history = JSON.stringify(await f.manager.getTimeline(f.agent.id));
  expect(history).toContain("AGENT_KEY_FAILOVER_NO_KEY");
  expect(history).toContain("has reached its usage limit");
  expect(history).toContain("reported reset is about");
});

async function failHeldTurn(f: Awaited<ReturnType<typeof fixture>>, run: Promise<unknown>) {
  await vi.waitFor(() => expect(f.sessions[0]?.turnId).toBeTruthy());
  await vi.waitFor(() => expect(f.manager.getAgent(f.agent.id)?.lifecycle).toBe("running"));
  return {
    fail: () =>
      f.sessions[0].emit({
        type: "turn_failed",
        provider: "p0",
        turnId: f.sessions[0].turnId,
        error: "usage_limit_reached",
      }),
    run,
  };
}

test.each([1, 3])(
  "steering a running turn %i time(s) keeps automatic failover for a later limit",
  async (count) => {
    const f = await fixture(["hold", "success"]);
    const run = f.manager.runAgent(f.agent.id, "Original request", { clientMessageId: "orig" });
    const held = await failHeldTurn(f, run);
    for (let i = 0; i < count; i++) {
      const result = await f.manager.steerAgentRun(f.agent.id, `Steer ${i}`, {
        clientMessageId: `steer-${i}`,
      });
      expect(result.status).toBe("accepted");
    }
    held.fail();
    await run;
    expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1"]);
    // The replacement continues the newest accepted intent once, never the stale original.
    expect(f.starts[1].prompt).toBe(`Steer ${count - 1}`);
    expect(f.steers).toHaveLength(count);
    expect(f.steers.every((s) => s.provider === "p0")).toBe(true);
    expect(f.sessions[1].config.daemonAppendSystemPrompt).toContain(
      "do not repeat completed side effects",
    );
  },
);

test("steering with Automatic switching off still leaves the limit for manual recovery", async () => {
  const f = await fixture(["hold", "success"]);
  await f.manager.setAutoKeyFailover(f.agent.id, false);
  const run = f.manager.runAgent(f.agent.id, "Original request");
  const held = await failHeldTurn(f, run);
  await f.manager.steerAgentRun(f.agent.id, "Steer", { clientMessageId: "steer" });
  held.fail();
  await expect(run).rejects.toThrow("usage_limit_reached");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0"]);
});

test("steering never switches to an incompatible account", async () => {
  const f = await fixture(["hold", "success"]);
  f.providerDefinitions.p1.directKeySource = "other-service";
  f.manager.updateProviderRegistry({
    clients: f.clients,
    providerDefinitions: f.providerDefinitions,
  });
  const run = f.manager.runAgent(f.agent.id, "Original request");
  const held = await failHeldTurn(f, run);
  await f.manager.steerAgentRun(f.agent.id, "Steer", { clientMessageId: "steer" });
  held.fail();
  await expect(run).rejects.toThrow("usage_limit_reached");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0"]);
});

test("a steer that reverses the request and carries an attachment is what the replacement continues", async () => {
  const f = await fixture(["hold", "success"]);
  const attachment = {
    type: "text" as const,
    mimeType: "text/plain",
    title: "Spec",
    text: "spec body",
  };
  const run = f.manager.runAgent(f.agent.id, [{ type: "text", text: "Do A" }, attachment]);
  const held = await failHeldTurn(f, run);
  await f.manager.steerAgentRun(f.agent.id, "Cancel A; do B instead", { clientMessageId: "s1" });
  held.fail();
  await run;
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1"]);
  expect(f.starts[1].prompt).toEqual([
    attachment,
    { type: "text", text: "Cancel A; do B instead" },
  ]);
});

test("a revoked steer admission prevents the replacement", async () => {
  const f = await fixture(["hold", "success"]);
  let revoked = false;
  const run = f.manager.runAgent(f.agent.id, "Original request");
  const held = await failHeldTurn(f, run);
  await f.manager.steerAgentRun(f.agent.id, "Steer", {
    clientMessageId: "s1",
    assertCanRun() {
      if (revoked) throw new Error("revoked");
    },
  });
  revoked = true;
  held.fail();
  await expect(run).rejects.toThrow();
  expect(f.starts.map((s) => s.provider)).toEqual(["p0"]);
});

test("an ambiguous steer delivery error retires recovery instead of replaying", async () => {
  const f = await fixture(["hold", "success"]);
  const run = f.manager.runAgent(f.agent.id, "Original request");
  const held = await failHeldTurn(f, run);
  f.sessions[0].steerActiveTurn = async () => {
    throw new Error("connection lost after delivery");
  };
  await expect(
    f.manager.steerAgentRun(f.agent.id, "Steer", { clientMessageId: "s1" }),
  ).rejects.toThrow("connection lost");
  held.fail();
  await expect(run).rejects.toThrow("usage_limit_reached");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0"]);
});

test("a steer denied before delivery keeps automatic failover", async () => {
  const f = await fixture(["hold", "success"]);
  const run = f.manager.runAgent(f.agent.id, "Original request");
  const held = await failHeldTurn(f, run);
  await expect(
    f.manager.steerAgentRun(f.agent.id, "Steer", {
      clientMessageId: "s1",
      assertCanRun() {
        throw new Error("not admitted");
      },
    }),
  ).rejects.toThrow("not admitted");
  expect(f.steers).toHaveLength(0);
  held.fail();
  await run;
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1"]);
  expect(f.starts[1].prompt).toBe("Original request");
});

test("a system notification steered into the turn is the continued intent after a limit", async () => {
  const f = await fixture(["hold", "success"]);
  const run = f.manager.runAgent(f.agent.id, "Original request");
  const held = await failHeldTurn(f, run);
  const { prompt, messageId } = prepareAgentMessage(
    "Child finished.",
    { kind: "agent-notification", agentId: "child", title: "Child", event: "finished" },
    "child-result",
  );
  expect(
    await f.manager.deliverSystemNotification(f.agent.id, prompt, { clientMessageId: messageId }),
  ).toBe("delivered");
  held.fail();
  await run;
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1"]);
  expect(f.starts[1].prompt).toEqual(prompt);
});

test("the replacement carries the newest steer's message identity and keeps the original fences", async () => {
  const f = await fixture(["hold", "success"]);
  const originalFence = vi.fn();
  const run = f.manager.runAgent(f.agent.id, "Do A", {
    clientMessageId: "orig",
    taskMode: "plan",
    assertCanRun: originalFence,
  });
  const held = await failHeldTurn(f, run);
  await f.manager.steerAgentRun(f.agent.id, "Do B instead", {
    clientMessageId: "steer-1",
    taskMode: "plan",
  });
  const calls = originalFence.mock.calls.length;
  held.fail();
  await run;
  expect(f.starts[1].prompt).toBe("Do B instead");
  expect(f.starts[1].options).toMatchObject({ clientMessageId: "steer-1", taskMode: "plan" });
  expect(originalFence.mock.calls.length).toBeGreaterThan(calls);
});

test("attachments from the original and a steer both reach the replacement once", async () => {
  const f = await fixture(["hold", "success"]);
  const first = { type: "text" as const, mimeType: "text/plain", title: "One", text: "1" };
  const second = { type: "text" as const, mimeType: "text/plain", title: "Two", text: "2" };
  const run = f.manager.runAgent(f.agent.id, [{ type: "text", text: "Do A" }, first]);
  const held = await failHeldTurn(f, run);
  await f.manager.steerAgentRun(f.agent.id, [{ type: "text", text: "Do B" }, second], {
    clientMessageId: "s1",
  });
  held.fail();
  await run;
  expect(f.starts[1].prompt).toEqual([first, { type: "text", text: "Do B" }, second]);
});

test("an original image that a steer would silently re-cover stops recovery truthfully", async () => {
  const f = await fixture(["hold", "success"]);
  const image = {
    type: "image" as const,
    mimeType: "image/png",
    data: "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nAXBAQEAAAjDIKI9ms0niOTQKg9AGAe6dfu8vgAAAABJRU5ErkJggg==",
  };
  const run = f.manager.runAgent(f.agent.id, [{ type: "text", text: "Use the image" }, image]);
  const held = await failHeldTurn(f, run);
  expect(
    (await f.manager.steerAgentRun(f.agent.id, "Actually do B", { clientMessageId: "s1" })).status,
  ).toBe("accepted");
  held.fail();
  await expect(run).rejects.toThrow("usage_limit_reached");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0"]);
});

test("a steer without its own message id does not inherit the original id", async () => {
  const f = await fixture(["hold", "success"]);
  const run = f.manager.runAgent(f.agent.id, "Do A", { clientMessageId: "orig" });
  const held = await failHeldTurn(f, run);
  await f.manager.steerAgentRun(f.agent.id, "Do B");
  held.fail();
  await run;
  expect(f.starts[1].prompt).toBe("Do B");
  expect(f.starts[1].options?.clientMessageId).toBeUndefined();
});

test("a steer carrying its own native-start admission still lets the replacement start", async () => {
  const f = await fixture(["hold", "success"]);
  const original = { assertCurrent: vi.fn() };
  const steer = { assertCurrent: vi.fn() };
  const run = f.manager.runAgent(f.agent.id, "Do A", { initializationAdmission: original });
  const held = await failHeldTurn(f, run);
  await f.manager.steerAgentRun(f.agent.id, "Do B", {
    clientMessageId: "s1",
    initializationAdmission: steer,
  });
  held.fail();
  await run;
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1"]);
  // The composite admission is host-only and stripped before provider dispatch.
  expect(f.starts[1].options?.initializationAdmission).toBeUndefined();
});

test("stop while a steer is accepted never resurrects the continuation", async () => {
  const f = await fixture(["hold", "success"]);
  const run = f.manager.runAgent(f.agent.id, "Original request");
  const held = await failHeldTurn(f, run);
  await f.manager.steerAgentRun(f.agent.id, "Steer", { clientMessageId: "s1" });
  await f.manager.cancelAgentRun(f.agent.id);
  held.fail();
  await run.catch(() => undefined);
  expect(f.starts.map((s) => s.provider)).toEqual(["p0"]);
});

test("a steer with no clientMessageId still keeps one canonical user message after a switch", async () => {
  const f = await fixture(["hold", "success"]);
  const run = f.manager.runAgent(f.agent.id, "Original request", { clientMessageId: "orig" });
  const held = await failHeldTurn(f, run);
  await f.manager.steerAgentRun(f.agent.id, "Steer");
  held.fail();
  await run;
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p1"]);
  const users = (await f.manager.getTimeline(f.agent.id)).filter(
    (item) => item.type === "user_message",
  );
  expect(users.length).toBeLessThanOrEqual(2);
});

test("a limit failure on a provider-started turn switches accounts and continues once", async () => {
  const f = await fixture(["success", "success"]);
  // No prompt stream is running: this is a turn the provider started on its own.
  f.sessions[0].emit({
    type: "turn_failed",
    provider: "p0",
    turnId: "autonomous-turn-1",
    error: "You've hit your 5-hour limit · resets 12:30pm (America/Chicago)",
  });
  await vi.waitFor(() => expect(f.manager.getAgent(f.agent.id)?.provider).toBe("p1"));
  await vi.waitFor(async () =>
    expect(await f.manager.getTimeline(f.agent.id)).toContainEqual({
      type: "notification",
      level: "info",
      message:
        "Switched to “Account 1”. Continuing the interrupted work. The native session, its cache, provider subagents and in-flight tool state were replaced; older history is still saved in this chat.",
    }),
  );
  await vi.waitFor(() => expect(f.starts.map((s) => s.provider)).toEqual(["p1"]));
});

test("an autonomous failure that is not a limit or authentication failure never switches", async () => {
  const f = await fixture(["success", "success"]);
  f.sessions[0].emit({
    type: "turn_failed",
    provider: "p0",
    turnId: "autonomous-turn-2",
    error: "Tool crashed",
  });
  await new Promise((r) => setTimeout(r, 50));
  expect(f.manager.getAgent(f.agent.id)?.provider).toBe("p0");
});

test("failover follows the pool's order unless the chat has its own", async () => {
  const bridge = {
    refresh: async () => false,
    recordBench: () => true,
    rank: () => ["p2", "p0", "p1"],
  };
  const f = await fixture(["stream", "success", "success"], { credentialPoolBridge: bridge });
  f.manager.updateProviderRegistry({ clients: f.clients, providerDefinitions: POOLED_HOMES });
  await f.manager.runAgent(f.agent.id, "Finish");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p2"]);
});

test("a connection the pool reports dead is skipped", async () => {
  const bridge = {
    refresh: async () => false,
    recordBench: () => true,
    health: (id: string) => (id === "p1" ? ("dead" as const) : ("ready" as const)),
  };
  const f = await fixture(["stream", "success", "success"], { credentialPoolBridge: bridge });
  f.manager.updateProviderRegistry({ clients: f.clients, providerDefinitions: POOLED_HOMES });
  await f.manager.runAgent(f.agent.id, "Finish");
  expect(f.starts.map((s) => s.provider)).toEqual(["p0", "p2"]);
});

test("a local owner turn ends its owner marking when anyone else steers it, and when it ends", async () => {
  const f = await fixture(["hold", "success"]);
  await f.manager.setAutoKeyFailover(f.agent.id, false);
  expect(f.manager.getLocalOwnerTurn(f.agent.id)).toBeNull();
  const run = f.manager.runAgent(f.agent.id, "Check my calendar", { localOwnerRequest: true });
  const held = await failHeldTurn(f, run);
  const turn = f.manager.getLocalOwnerTurn(f.agent.id);
  expect(turn).not.toBeNull();
  await f.manager.steerAgentRun(f.agent.id, "And tomorrow", {
    clientMessageId: "own",
    localOwnerRequest: true,
  });
  expect(f.manager.getLocalOwnerTurn(f.agent.id)).toBe(turn);
  await f.manager.steerAgentRun(f.agent.id, "From a phone", {
    clientMessageId: "other",
    restartPrincipalId: "phone",
  });
  expect(f.manager.getLocalOwnerTurn(f.agent.id)).toBeNull();
  await f.manager.steerAgentRun(f.agent.id, "Owner again", {
    clientMessageId: "own-2",
    localOwnerRequest: true,
  });
  expect(f.manager.getLocalOwnerTurn(f.agent.id)).toBeNull();
  held.fail();
  await expect(run).rejects.toThrow("usage_limit_reached");
  expect(f.manager.getLocalOwnerTurn(f.agent.id)).toBeNull();
});
