import { describe, expect, it, vi } from "vitest";
import {
  openConversationHandoff,
  type ConversationHandoffClient,
  type HandoffModelInputs,
} from "./model";
import { CONVERSATION_CONTEXT_MAX_CHARS } from "./parse";
import { strToU8, zipSync } from "fflate";
import { CONVERSATION_FILE_MAX_BYTES } from "./intake";

function fixture() {
  const createAgent = vi.fn(async (_options: unknown) => ({ id: "new-agent", cwd: "/project" }));
  const client = { createAgent } as unknown as ConversationHandoffClient;
  const inputs: HandoffModelInputs = {
    client,
    active: true,
    providers: [{ provider: "codex", label: "Codex" }],
    targets: [{ cwd: "/project", label: "Project", workspaceId: "workspace-1" }],
    createKey: () => "handoff-request-1",
  };
  const model = openConversationHandoff(inputs);
  return { createAgent, client, inputs, model };
}
function ready(model: ReturnType<typeof openConversationHandoff>) {
  model.setInput("You: build a timer\nAssistant: use an accessible form");
  model.review();
  model.setRequest("Implement the timer in this project");
}

describe("conversation handoff lifecycle", () => {
  it("opens an export for review without sending and visibly replaces the old paste", async () => {
    const { model, createAgent } = fixture();
    ready(model);
    const readBytes = vi.fn(async () => zipSync({ "chat.txt": strToU8("You: imported context") }));
    await model.importFile(async () => [
      { fileName: "history.zip", mimeType: "application/zip", readBytes },
    ]);
    expect(readBytes).toHaveBeenCalledWith(CONVERSATION_FILE_MAX_BYTES);
    expect(model.getState()).toMatchObject({
      input: "",
      inputRevision: 1,
      fileName: "history.zip",
      context: "You: imported context",
      request: "Implement the timer in this project",
      filePending: false,
    });
    expect(createAgent).not.toHaveBeenCalled();
    expect(model.canSubmit()).toBe(true);
  });
  it("retains drafts on picker cancellation and makes read errors recoverable", async () => {
    const { model } = fixture();
    ready(model);
    await model.importFile(async () => null);
    expect(model.getState().context).toContain("build a timer");
    expect(model.canSubmit()).toBe(true);
    await model.importFile(async () => {
      throw new Error("/outside/private-export.json");
    });
    expect(model.getState().fileResult).toEqual({ status: "invalid", code: "readFailed" });
    expect(JSON.stringify(model.getState())).not.toContain("/outside/private-export.json");
    expect(model.canSubmit()).toBe(false);
    await model.importFile(async () => [
      {
        fileName: "chat.txt",
        mimeType: "text/plain",
        readBytes: async () => strToU8("You: replacement"),
      },
    ]);
    expect(model.canSubmit()).toBe(true);
  });
  it("rejects oversized metadata and multiple files before reading bytes", async () => {
    const { model } = fixture();
    const readBytes = vi.fn();
    const file = {
      fileName: "chat.json",
      mimeType: "application/json",
      readBytes,
      byteSize: CONVERSATION_FILE_MAX_BYTES + 1,
    };
    await model.importFile(async () => [file]);
    expect(model.getState().fileResult).toEqual({ status: "invalid", code: "fileTooLarge" });
    await model.importFile(async () => [file, file]);
    expect(model.getState().fileResult).toEqual({ status: "invalid", code: "unsupportedFile" });
    expect(readBytes).not.toHaveBeenCalled();
  });
  it("reports the shared reader's pre-read size denial without exposing its message", async () => {
    const { model } = fixture();
    const error = new Error("private path");
    error.name = "SelectedFileTooLargeError";
    await model.importFile(async () => [
      {
        fileName: "history.zip",
        mimeType: "application/zip",
        readBytes: async () => {
          throw error;
        },
      },
    ]);
    expect(model.getState().fileResult).toEqual({ status: "invalid", code: "fileTooLarge" });
  });
  it("blocks duplicate picking and submission while a file is loading", async () => {
    const { model, createAgent } = fixture();
    ready(model);
    let finish!: (bytes: Uint8Array) => void;
    const secondPick = vi.fn();
    const pending = model.importFile(async () => [
      {
        fileName: "chat.txt",
        mimeType: "text/plain",
        readBytes: () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      },
    ]);
    await Promise.resolve();
    expect(model.getState().filePending).toBe(true);
    await model.importFile(secondPick);
    await model.submit();
    expect(secondPick).not.toHaveBeenCalled();
    expect(createAgent).not.toHaveBeenCalled();
    finish(strToU8("You: next context"));
    await pending;
    expect(model.getState().context).toBe("You: next context");
  });
  it.each(["close", "client", "tab"])(
    "discards late file reads after %s scope changes",
    async (change) => {
      const { model, inputs } = fixture();
      ready(model);
      let finish!: (bytes: Uint8Array) => void;
      const pending = model.importFile(async () => [
        {
          fileName: "chat.txt",
          mimeType: "text/plain",
          readBytes: () =>
            new Promise((resolve) => {
              finish = resolve;
            }),
        },
      ]);
      await Promise.resolve();
      if (change === "close") {
        model.close();
        model.activate();
      } else if (change === "client") model.applyInputs({ ...inputs, client: null });
      else {
        model.applyInputs({ ...inputs, active: false });
        model.applyInputs(inputs);
      }
      finish(strToU8("You: old host result"));
      await pending;
      expect(model.getState().context).toContain("build a timer");
      expect(model.getState().fileName).toBeNull();
      expect(model.getState().filePending).toBe(false);
    },
  );
  it("allows local export review before projects or a host are available", async () => {
    const { model, inputs } = fixture();
    model.applyInputs({ ...inputs, client: null, targets: [] });
    await model.importFile(async () => [
      {
        fileName: "chat.txt",
        mimeType: "text/plain",
        readBytes: async () => strToU8("You: offline context"),
      },
    ]);
    expect(model.getState().context).toBe("You: offline context");
    expect(model.canSubmit()).toBe(false);
  });
  it("reattaches a preserved model during React effect replay, then stops real disposed work", async () => {
    const { model } = fixture();
    ready(model);
    model.close();
    expect(model.canSubmit()).toBe(false);
    model.activate();
    expect(model.canSubmit()).toBe(true);
    expect(model.getState().request).toBe("Implement the timer in this project");
    model.close();
    expect(await model.submit()).toBeNull();
  });
  it("requires review and a next request; creates an ordinary provider session with exact reviewed context", async () => {
    const { createAgent, model } = fixture();
    model.setInput("old conversation");
    model.setRequest("next task");
    expect(model.canSubmit()).toBe(false);
    expect(createAgent).not.toHaveBeenCalled();
    model.review();
    model.setContext("The exact edited context");
    await model.submit();
    expect(createAgent).toHaveBeenCalledOnce();
    expect(createAgent).toHaveBeenCalledWith({
      config: { provider: "codex", cwd: "/project" },
      workspaceId: "workspace-1",
      confirmRemoteAgent: true,
      idempotencyKey: "handoff-request-1",
      initialPrompt: expect.stringContaining("The exact edited context"),
    });
    const options = createAgent.mock.calls[0]![0] as Record<string, unknown>;
    expect(options).not.toHaveProperty("resume");
    expect(options).not.toHaveProperty("mode");
    expect(options).not.toHaveProperty("model");
    expect(options.initialPrompt).toContain("Previous conversation from ChatGPT");
  });

  it("keeps draft and destination through tab/catalog updates, requiring current target availability", () => {
    const { inputs, model } = fixture();
    ready(model);
    const context = model.getState().context;
    model.applyInputs({ ...inputs, active: false });
    expect(model.canSubmit()).toBe(false);
    model.applyInputs({ ...inputs, providers: [...inputs.providers] });
    expect(model.canSubmit()).toBe(true);
    expect(model.getState().context).toBe(context);
    expect(model.getState().request).toBe("Implement the timer in this project");
    model.applyInputs({ ...inputs, targets: [] });
    expect(model.canSubmit()).toBe(false);
    expect(model.getState().target).toEqual(inputs.targets[0]);
    expect(model.getState().context).toBe(context);
    model.applyInputs(inputs);
    expect(model.canSubmit()).toBe(true);
  });

  it("preserves an explicit provider during loading and removal, without silently switching providers", async () => {
    const { createAgent, inputs, model } = fixture();
    const providers = [...inputs.providers, { provider: "claude" as const, label: "Claude Code" }];
    model.applyInputs({ ...inputs, providers });
    model.setProvider("claude");
    ready(model);
    model.applyInputs({ ...inputs, catalogStatus: "loading", providers: [] });
    expect(model.getState().provider?.provider).toBe("claude");
    expect(model.canSubmit()).toBe(false);
    expect(await model.submit()).toBeNull();
    model.applyInputs({ ...inputs, catalogStatus: "ready" });
    expect(model.getState().provider?.provider).toBe("claude");
    expect(model.canSubmit()).toBe(false);
    expect(createAgent).not.toHaveBeenCalled();
    model.applyInputs({ ...inputs, providers });
    expect(model.canSubmit()).toBe(true);
    model.applyInputs({ ...inputs, catalogStatus: "unsupported", providers });
    expect(model.canSubmit()).toBe(false);
    model.applyInputs(inputs);
    model.setProvider("codex");
    expect(model.canSubmit()).toBe(true);
  });

  it("invalidates stale review on input edits and blocks oversized edited context", () => {
    const { model } = fixture();
    ready(model);
    model.setInput("{invalid edit");
    expect(model.canSubmit()).toBe(false);
    expect(model.getState().parsed).toBeNull();
    model.review();
    expect(model.getState().parsed).toEqual({ status: "invalid", code: "invalidJson" });
    ready(model);
    model.setContext("x".repeat(CONVERSATION_CONTEXT_MAX_CHARS + 1));
    expect(model.canSubmit()).toBe(false);
    expect(model.getState().failure).toBe("contextTooLarge");
  });

  it("prevents duplicate presses and suppresses a late result after host/project disposal", async () => {
    const { createAgent, model } = fixture();
    let finish!: (agent: { id: string; cwd: string }) => void;
    createAgent.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    ready(model);
    const first = model.submit();
    expect(await model.submit()).toBeNull();
    expect(createAgent).toHaveBeenCalledOnce();
    model.close();
    finish({ id: "old-host-agent", cwd: "/project" });
    expect(await first).toBeNull();
  });

  it("does not navigate a user who switched tabs while creation was in flight", async () => {
    const { createAgent, inputs, model } = fixture();
    let finish!: (agent: { id: string; cwd: string }) => void;
    createAgent.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    ready(model);
    const first = model.submit();
    model.applyInputs({ ...inputs, active: false });
    finish({ id: "created", cwd: "/project" });
    expect(await first).toBeNull();
  });

  it("retains failed input and reuses the creation key on an unchanged retry", async () => {
    const { createAgent, model, inputs } = fixture();
    createAgent.mockRejectedValueOnce(new Error("untrusted diagnostic text"));
    ready(model);
    expect(await model.submit()).toBeNull();
    expect(model.getState().failure).toBe("createFailed");
    expect(model.getState().request).toBe("Implement the timer in this project");
    model.applyInputs({ ...inputs, catalogStatus: "loading", providers: [], targets: [] });
    model.applyInputs(inputs);
    await model.submit();
    const keys = createAgent.mock.calls.map(
      ([options]) => (options as { idempotencyKey: string }).idempotencyKey,
    );
    expect(keys).toEqual(["handoff-request-1", "handoff-request-1"]);
  });
});
