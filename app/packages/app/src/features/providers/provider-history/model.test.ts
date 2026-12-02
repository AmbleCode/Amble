import { describe, expect, it, vi } from "vitest";
import { createProviderHistoryModel, type ProviderHistoryClient } from "./model";

const entry = (id: string, cwd = "/projects/timer", providerId = "codex") => ({
  providerId,
  providerHandleId: id,
  cwd,
  providerLabel: "Codex",
  title: id,
  firstPromptPreview: null,
  lastPromptPreview: null,
  lastActivityAt: "2026-10-01T10:00:00Z",
});
function fixture() {
  const fetch = vi.fn().mockResolvedValue({ entries: [] });
  const add = vi.fn().mockResolvedValue({ id: "agent", cwd: "/projects/timer" });
  const model = createProviderHistoryModel({
    fetchRecentProviderSessions: fetch,
    importAgent: add,
  } as unknown as ProviderHistoryClient);
  return { fetch, add, model };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { resolve, promise };
}
describe("automatic provider history", () => {
  it("does nothing before choosing an app", () => {
    const { fetch, add, model } = fixture();
    expect(model.getSnapshot().status).toBe("idle");
    expect(fetch).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
  });
  it("adds every discovered page without retargeting source folders", async () => {
    const { fetch, add, model } = fixture();
    fetch
      .mockResolvedValueOnce({ entries: [entry("one"), entry("two", "/projects/other/worktree")] })
      .mockResolvedValueOnce({ entries: [entry("three")] });
    await model.start("codex");
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(fetch).toHaveBeenCalledWith({
      providers: ["codex"],
      limit: 200,
      preserveArchived: true,
    });
    expect(add.mock.calls.map(([args]) => args)).toEqual([
      {
        providerId: "codex",
        providerHandleId: "one",
        cwd: "/projects/timer",
        preserveArchived: true,
      },
      {
        providerId: "codex",
        providerHandleId: "two",
        cwd: "/projects/other/worktree",
        preserveArchived: true,
      },
      {
        providerId: "codex",
        providerHandleId: "three",
        cwd: "/projects/timer",
        preserveArchived: true,
      },
    ]);
    expect(model.getSnapshot()).toMatchObject({ status: "complete", added: 3, failed: 0 });
  });
  it("continues past the initial 200 sessions", async () => {
    const { fetch, add, model } = fixture();
    fetch
      .mockResolvedValueOnce({
        entries: Array.from({ length: 200 }, (_, i) => entry(`session-${i}`)),
      })
      .mockResolvedValueOnce({ entries: [entry("older")] });
    await model.start("codex");
    expect(add).toHaveBeenCalledTimes(201);
    expect(model.getSnapshot().status).toBe("complete");
  });
  it("deduplicates provider handles and refuses an unconfirmed completion", async () => {
    const { fetch, add, model } = fixture();
    fetch.mockResolvedValue({ entries: [entry("one"), entry("one")] });
    await model.start("codex");
    expect(add).toHaveBeenCalledTimes(1);
    expect(model.getSnapshot()).toMatchObject({ status: "failed", error: "incomplete" });
  });
  it.each([entry("other", "/projects/other", "claude"), entry("missing", "")])(
    "rejects an unexpected app or missing directory",
    async (row) => {
      const { fetch, add, model } = fixture();
      fetch.mockResolvedValue({ entries: [row] });
      await model.start("codex");
      expect(add).not.toHaveBeenCalled();
      expect(model.getSnapshot()).toMatchObject({ status: "failed", error: "discovery" });
    },
  );
  it("keeps partial successes and retries only the host's remaining work", async () => {
    const { fetch, add, model } = fixture();
    fetch.mockResolvedValueOnce({ entries: [entry("one"), entry("failed")] });
    add
      .mockResolvedValueOnce({ id: "one" })
      .mockRejectedValueOnce(new Error("secret native error"));
    await model.start("codex");
    expect(model.getSnapshot()).toMatchObject({
      status: "failed",
      added: 1,
      failed: 1,
      error: "import",
    });
    expect(JSON.stringify(model.getSnapshot())).not.toContain("secret");
    fetch.mockResolvedValueOnce({ entries: [entry("failed")] });
    await model.start("codex");
    expect(add.mock.calls.map(([args]) => args.providerHandleId)).toEqual([
      "one",
      "failed",
      "failed",
    ]);
    expect(model.getSnapshot()).toMatchObject({ status: "complete", added: 2, failed: 0 });
  });
  it("does not treat a reported provider error as an empty successful search", async () => {
    const { fetch, model } = fixture();
    fetch.mockResolvedValue({
      entries: [],
      providerErrors: [{ provider: "codex", message: "private detail" }],
    });
    await model.start("codex");
    expect(model.getSnapshot()).toMatchObject({ status: "failed", error: "discovery" });
  });
  it("distinguishes unsupported history from an empty successful discovery", async () => {
    const { fetch, model } = fixture();
    fetch.mockResolvedValue({
      entries: [],
      providerErrors: [
        { provider: "codex", message: "provider_history_unavailable: not supported" },
      ],
    });
    await model.start("codex");
    expect(model.getSnapshot()).toMatchObject({ status: "failed", error: "unsupported" });
  });
  it("stops after the current import and blocks duplicate app clicks", async () => {
    const { fetch, add, model } = fixture();
    const pending = deferred<object>();
    fetch.mockResolvedValueOnce({ entries: [entry("one"), entry("two")] });
    add.mockReturnValueOnce(pending.promise);
    const run = model.start("codex");
    await vi.waitFor(() => expect(add).toHaveBeenCalledTimes(1));
    await model.start("claude");
    model.stop();
    pending.resolve({ id: "one" });
    await run;
    expect(add).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(model.getSnapshot()).toMatchObject({ status: "stopped", added: 1 });
  });
  it("disposal discards a late discovery response and starts no imports", async () => {
    const { fetch, add, model } = fixture();
    const pending = deferred<object>();
    fetch.mockReturnValueOnce(pending.promise);
    const run = model.start("codex");
    model.dispose();
    pending.resolve({ entries: [entry("one")] });
    await run;
    expect(add).not.toHaveBeenCalled();
  });
  it("disposal discards a late import and cannot affect a new host", async () => {
    const { fetch, add, model } = fixture();
    const pending = deferred<object>();
    fetch.mockResolvedValueOnce({ entries: [entry("one"), entry("two")] });
    add.mockReturnValueOnce(pending.promise);
    const run = model.start("codex");
    await vi.waitFor(() => expect(add).toHaveBeenCalledTimes(1));
    model.dispose();
    const before = model.getSnapshot();
    pending.resolve({ id: "one" });
    await run;
    expect(model.getSnapshot()).toEqual(before);
    expect(add).toHaveBeenCalledTimes(1);
  });
  it("survives the strict-mode setup/cleanup cycle without accepting old responses", async () => {
    const { fetch, add, model } = fixture();
    const pending = deferred<object>();
    fetch.mockReturnValueOnce(pending.promise);
    const oldRun = model.start("codex");
    model.dispose();
    model.activate();
    await model.start("claude");
    pending.resolve({ entries: [entry("old")] });
    await oldRun;
    expect(model.getSnapshot()).toMatchObject({ provider: "claude", status: "complete" });
    expect(add).not.toHaveBeenCalled();
  });
});
