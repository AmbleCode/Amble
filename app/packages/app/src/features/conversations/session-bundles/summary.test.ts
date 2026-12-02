import { describe, expect, it, vi } from "vitest";
import { parseSessionBundle, serializeSessionBundle } from "./format";
import { openSessionBundleForm } from "./model";
import type { SessionBundleClient } from "./read";
import { generateSessionHandoff, parseHandoffSections, splitHandoffContext } from "./summary";

const sections = {
  goal: "Repair login while preserving the original redirect requirement.",
  constraints: "Keep existing device and project permissions.",
  decisions: "Use the existing cookie owner; reject a second auth implementation.",
  completedWork: "Updated src/login.ts and retained draft edits.",
  verification: "Provider reports npm test passed; physical phone acceptance is pending.",
  openIssues: "Check expired sessions on the phone.",
  nextSteps: "1. Review changes.\n2. Test the phone.\n3. Continue the original task.",
};
const agent = {
  id: "a",
  workspaceId: "w",
  cwd: "/project",
  title: "Login",
  provider: "claude",
  model: "model",
  thinkingOptionId: "high",
};
function fixture(history = "Original requirement\nLater correction\nFinal status") {
  let helperId = "";
  const host = {
    fetchAgents: vi.fn(async () => ({ entries: [] })),
    fetchAgentTimeline: vi.fn(async () => ({ agent, entries: [], error: null })),
    buildAgentForkContext: vi.fn(async () => ({
      agentId: "a",
      itemCount: 451,
      attachment: { text: history },
      error: null,
    })),
    getCheckoutDiff: vi.fn(async () => ({
      error: null,
      files: [{ path: "src/login.ts", patch: "PASSWORD=diff-secret" }],
    })),
    createAgent: vi.fn(async (options: { agentId: string }) => {
      helperId = options.agentId;
      return { ...agent, id: helperId };
    }),
    waitForFinish: vi.fn(async () => ({
      status: "idle",
      error: null,
      final: { ...agent, id: helperId },
      lastMessage: JSON.stringify(sections),
    })),
    cancelAgent: vi.fn(async () => undefined),
    archiveAgent: vi.fn(async () => undefined),
  };
  return { host, client: host as unknown as SessionBundleClient };
}
const generate = (
  client: SessionBundleClient,
  includeDiff = false,
  signal = new AbortController().signal,
) => generateSessionHandoff(client, "w", "a", includeDiff, signal, vi.fn());

describe("comprehensive handoff", () => {
  it("uses full fork history beyond the transcript window, the same provider and an independent task", async () => {
    const { host, client } = fixture(
      "Early decision from entry 1\nFinal correction from entry 451",
    );
    const bundle = await generate(client, true);
    expect(host.fetchAgentTimeline).toHaveBeenCalledExactlyOnceWith("a", {
      direction: "tail",
      limit: 1,
      projection: "canonical",
    });
    expect(host.buildAgentForkContext).toHaveBeenCalledExactlyOnceWith("a");
    const request = host.createAgent.mock.calls[0][0] as unknown as Parameters<
      NonNullable<SessionBundleClient["createAgent"]>
    >[0];
    expect(request).toMatchObject({
      workspaceId: "w",
      cwd: "/project",
      provider: "claude",
      model: "model",
      thinkingOptionId: "high",
      labels: { "paseo.parent-agent-id": "a" },
    });
    expect(request.agentId).not.toBe("a");
    // Archive after collecting the final response; an already unloaded task has no lastMessage.
    expect(request.autoArchive).toBeUndefined();
    const attachment = request.attachments?.[0];
    if (!attachment || attachment.type !== "text") throw new Error("Expected text context");
    expect(attachment.text).toContain("Early decision from entry 1");
    expect(attachment.text).toContain("Final correction from entry 451");
    expect(attachment.text).not.toContain("diff-secret");
    expect(request.initialPrompt).toContain("Do not call tools");
    expect(bundle.transcript).toHaveLength(1);
    expect(bundle.transcript[0].kind).toBe("handoff_summary");
    for (const value of Object.values(sections)) expect(bundle.transcript[0].text).toContain(value);
    expect(bundle.selection.description).toContain("all 451 entries");
    expect(bundle.selection.description).toContain("images, hidden reasoning");
    expect(bundle.redactions).toBeGreaterThan(0);
    expect(parseSessionBundle(serializeSessionBundle(bundle))).toEqual(bundle);
    expect(host.cancelAgent).not.toHaveBeenCalled();
    expect(host.archiveAgent).toHaveBeenCalledExactlyOnceWith(request.agentId);
  });

  it("preserves every character across chunks and merges all parts without exposing split secrets", async () => {
    const history =
      "EARLY REQUIREMENT\n" +
      "x".repeat(47_980) +
      "\n-----BEGIN PRIVATE KEY-----\nprivate-body\n-----END PRIVATE KEY-----\n" +
      "y".repeat(54_000) +
      "\nFINAL CORRECTION";
    expect(splitHandoffContext(history).join("")).toBe(history);
    const emoji = "x".repeat(47_999) + "😀" + "z".repeat(48_000);
    expect(splitHandoffContext(emoji).join("")).toBe(emoji);
    for (const part of splitHandoffContext(emoji)) expect(part).not.toMatch(/[\uD800-\uDBFF]$/);
    const { host, client } = fixture(history);
    const bundle = await generate(client);
    const requests = host.createAgent.mock.calls.map(
      ([request]) => request as unknown as { attachments: { text: string }[] },
    );
    expect(requests).toHaveLength(4); // Three history parts and one merged handoff.
    const original = requests
      .slice(0, 3)
      .map((request) => request.attachments[0].text)
      .join("");
    expect(original).toContain("EARLY REQUIREMENT");
    expect(original).toContain("FINAL CORRECTION");
    expect(original).not.toContain("private-body");
    expect(requests[3].attachments[0].text).toContain("History part 1:");
    expect(requests[3].attachments[0].text).toContain("History part 3:");
    expect(bundle.transcript[0].text.length).toBeLessThan(64_000);
  });

  it.each([
    "not JSON",
    JSON.stringify({ goal: "Only one field" }),
    JSON.stringify({ ...sections, resumeHandle: "unsafe" }),
  ])("rejects incomplete or unexpected output: %s", async (raw) => {
    const { host, client } = fixture();
    host.waitForFinish.mockResolvedValue({
      status: "idle",
      error: null,
      final: { ...agent, id: "" },
      lastMessage: raw,
    });
    host.waitForFinish.mockImplementation(async (id?: string) => ({
      status: "idle",
      error: null,
      final: { ...agent, id: id! },
      lastMessage: raw,
    }));
    await expect(generate(client)).rejects.toMatchObject({ code: "SESSION_BUNDLE_SUMMARY_FAILED" });
    expect(host.archiveAgent).toHaveBeenCalledOnce();
  });

  it("redacts provider output again and accepts a complete fenced JSON response", async () => {
    expect(parseHandoffSections("```json\n" + JSON.stringify(sections) + "\n```")).toEqual(
      sections,
    );
    const { host, client } = fixture();
    host.waitForFinish.mockImplementation(async (id?: string) => ({
      status: "idle",
      error: null,
      final: { ...agent, id: id! },
      lastMessage: JSON.stringify({ ...sections, goal: "API_KEY=provider-secret" }),
    }));
    const bundle = await generate(client);
    expect(bundle.transcript[0].text).not.toContain("provider-secret");
    expect(bundle.redactions).toBeGreaterThan(0);
  });

  it.each(["foreign-workspace", "foreign-agent", "denied", "missing-history", "diff-too-large"])(
    "does not create a task for an invalid source: %s",
    async (reason) => {
      const { host, client } = fixture();
      if (reason === "foreign-workspace")
        host.fetchAgentTimeline.mockResolvedValue({
          agent: { ...agent, workspaceId: "other" },
          entries: [],
          error: null,
        });
      if (reason === "foreign-agent")
        host.fetchAgentTimeline.mockResolvedValue({
          agent: { ...agent, id: "other" },
          entries: [],
          error: null,
        });
      if (reason === "denied") host.fetchAgentTimeline.mockRejectedValue(new Error("Denied"));
      if (reason === "missing-history")
        host.buildAgentForkContext.mockResolvedValue({
          agentId: "a",
          itemCount: 0,
          attachment: { text: "" },
          error: null,
        });
      if (reason === "diff-too-large")
        host.getCheckoutDiff.mockResolvedValue({
          error: null,
          files: [{ status: "too_large" }],
        } as never);
      await expect(generate(client, reason === "diff-too-large")).rejects.toThrow();
      expect(host.createAgent).not.toHaveBeenCalled();
    },
  );

  it("fails honestly on an older connection while leaving transcript export available", async () => {
    const { client } = fixture();
    delete client.buildAgentForkContext;
    await expect(generate(client)).rejects.toMatchObject({
      code: "SESSION_BUNDLE_SUMMARY_UNAVAILABLE",
    });
  });

  it("checks the host's creation capability before allocating a summary task", async () => {
    const { host, client } = fixture();
    client.getLastServerInfoMessage = vi.fn(
      () => ({ features: { creationLifecycle: false } }) as never,
    );
    await expect(generate(client)).rejects.toMatchObject({
      code: "SESSION_BUNDLE_SUMMARY_UNAVAILABLE",
    });
    expect(host.createAgent).not.toHaveBeenCalled();
    expect(host.fetchAgentTimeline).not.toHaveBeenCalled();
  });

  it.each(["permission", "timeout", "error"])(
    "does not publish incomplete output when the task ends with %s",
    async (status) => {
      const { host, client } = fixture();
      host.waitForFinish.mockImplementation(async (id?: string) => ({
        status,
        final: { ...agent, id: id! },
        error: null,
        lastMessage: JSON.stringify(sections),
      }));
      await expect(generate(client)).rejects.toMatchObject({
        code: "SESSION_BUNDLE_SUMMARY_FAILED",
      });
      const id = host.createAgent.mock.calls[0][0].agentId;
      expect(host.cancelAgent).toHaveBeenCalledExactlyOnceWith(id);
      expect(host.archiveAgent).toHaveBeenCalledExactlyOnceWith(id);
    },
  );

  it("cancels only its own task on close and ignores the late result", async () => {
    const { host, client } = fixture();
    let finish!: (value: unknown) => void;
    host.waitForFinish.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }) as never,
    );
    const copy = vi.fn(async () => undefined);
    const model = openSessionBundleForm(client, "w", copy);
    expect(model.getState().exportKind).toBe("summary");
    model.setAgent("a");
    const pending = model.prepareExport();
    await vi.waitFor(() => expect(host.waitForFinish).toHaveBeenCalled());
    const id = host.createAgent.mock.calls[0][0].agentId;
    model.setMode("import");
    await pending;
    expect(host.cancelAgent).toHaveBeenCalledExactlyOnceWith(id);
    expect(host.archiveAgent).toHaveBeenCalledExactlyOnceWith(id);
    expect(model.getState()).toMatchObject({ mode: "import", busy: false, preview: null });
    finish({ status: "idle", final: { ...agent, id }, lastMessage: JSON.stringify(sections) });
    expect(copy).not.toHaveBeenCalled();
  });

  it("guards duplicate generation, preserves the reviewed summary and copies only explicitly", async () => {
    const { host, client } = fixture();
    const copy = vi.fn(async (_raw: string) => undefined);
    const model = openSessionBundleForm(client, "w", copy);
    model.setAgent("a");
    await Promise.all([model.prepareExport(), model.prepareExport()]);
    expect(host.createAgent).toHaveBeenCalledOnce();
    expect(copy).not.toHaveBeenCalled();
    const preview = model.getState().preview;
    model.toggleEntry(0);
    model.setAllEntries(false);
    expect(model.getState().preview).toBe(preview);
    await model.exportPreview();
    expect(copy).toHaveBeenCalledExactlyOnceWith(preview);
  });

  it("resets progress while a retry reads fresh source history", async () => {
    const { host, client } = fixture();
    host.waitForFinish.mockImplementation(async (id?: string) => ({
      status: "permission",
      final: { ...agent, id: id! },
      error: null,
      lastMessage: "",
    }));
    const model = openSessionBundleForm(client, "w", vi.fn());
    model.setAgent("a");
    await model.prepareExport();
    expect(model.getState().summaryProgress).toEqual({ completed: 0, total: 1 });
    let finishRead!: (value: Awaited<ReturnType<typeof host.fetchAgentTimeline>>) => void;
    host.fetchAgentTimeline.mockImplementation(
      () =>
        new Promise((resolve) => {
          finishRead = resolve;
        }),
    );
    const retry = model.retry();
    expect(model.getState()).toMatchObject({ pending: "read", summaryProgress: null });
    model.setMode("import");
    finishRead({ agent, entries: [], error: null });
    await retry;
    expect(model.getState().preview).toBeNull();
  });

  it("does not touch a different task returned by the host", async () => {
    const { host, client } = fixture();
    host.createAgent.mockResolvedValue({ ...agent, id: "foreign" });
    await expect(generate(client)).rejects.toMatchObject({ code: "SESSION_BUNDLE_SUMMARY_FAILED" });
    expect(host.waitForFinish).not.toHaveBeenCalled();
    expect(host.cancelAgent).not.toHaveBeenCalled();
    expect(host.archiveAgent).not.toHaveBeenCalled();
  });
});
