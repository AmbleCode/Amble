import { expect, it, vi } from "vitest";
import { openSessionBundleForm } from "./model";
import type { SessionBundleClient } from "./read";

const raw = JSON.stringify({
  format: "amble-session-reference",
  version: 1,
  purpose: "human-review-only",
  exportedAt: "2026-10-03T12:00:00.000Z",
  title: "Handoff",
  provider: "claude",
  model: "model",
  transcript: [{ kind: "user_message", timestamp: "now", text: "echo untrusted-command" }],
  selection: { partial: false, description: "selected" },
  workingTreeDiff: "+password=secret",
  verification: [],
  redactions: 0,
});

it("previews and explicitly imports an inert reference without calling a host", () => {
  const copy = vi.fn();
  const model = openSessionBundleForm(null, "w", copy);
  model.setMode("import");
  model.setRaw(raw);
  model.previewImport();
  expect(model.getState().imported).toBe(false);
  expect(model.getState().preview).not.toContain("=secret");
  model.importReference();
  expect(model.getState().imported).toBe(true);
  expect(copy).not.toHaveBeenCalled();
  expect(model.getState().bundle?.transcript[0].text).toBe("echo untrusted-command");
});

it("invalid edits invalidate an older valid preview", () => {
  const model = openSessionBundleForm(null, "w", vi.fn());
  model.setMode("import");
  model.setRaw(raw);
  model.previewImport();
  model.setRaw("{");
  model.importReference();
  expect(model.getState().preview).toBeNull();
  expect(model.getState().imported).toBe(false);
  model.previewImport();
  expect(model.getState().error).toContain("SESSION_BUNDLE_INVALID");
});

it("ignores an export response after changing selection or closing", async () => {
  let resolve!: (value: unknown) => void;
  const host = {
    fetchAgentTimeline: vi.fn(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    ),
  } as unknown as SessionBundleClient;
  const model = openSessionBundleForm(host, "w", vi.fn());
  model.setExportKind("transcript");
  model.setAgent("a");
  const pending = model.prepareExport();
  model.setMode("import");
  model.close();
  resolve({ agent: null, entries: [] });
  await pending;
  expect(model.getState().preview).toBeNull();
});

it("copies only after explicit export and uses the exact reviewed snapshot", async () => {
  const host = {
    fetchAgentTimeline: vi.fn(async () => ({
      agent: { workspaceId: "w", title: "A", provider: "claude", model: null },
      error: null,
      hasOlder: false,
      hasNewer: false,
      entries: [{ timestamp: "now", item: { type: "user_message", text: "hello" } }],
    })),
  } as unknown as SessionBundleClient;
  const copy = vi.fn(async (_raw: string) => undefined);
  const model = openSessionBundleForm(host, "w", copy);
  model.setExportKind("transcript");
  model.setAgent("a");
  await model.prepareExport();
  expect(copy).not.toHaveBeenCalled();
  const preview = model.getState().preview;
  await model.exportPreview();
  expect(copy).toHaveBeenCalledExactlyOnceWith(preview);
  expect(model.getState().copied).toBe(true);
  model.toggleEntry(0);
  expect(JSON.parse(model.getState().preview!).transcript).toEqual([]);
  expect(model.getState().copied).toBe(false);
});

it("loads subsequent host directory pages without losing selected work", async () => {
  const host = {
    fetchAgents: vi
      .fn()
      .mockResolvedValueOnce({ entries: [], pageInfo: { hasMore: true, nextCursor: "page2" } })
      .mockResolvedValueOnce({
        entries: [{ agent: { id: "a", workspaceId: "w", title: "A" } }],
        pageInfo: { hasMore: false, nextCursor: null },
      }),
  } as unknown as SessionBundleClient;
  const model = openSessionBundleForm(host, "w", vi.fn());
  await model.loadConversations();
  model.setExportKind("transcript");
  model.setAgent("a");
  await model.loadMoreConversations();
  expect(host.fetchAgents).toHaveBeenLastCalledWith({ page: { limit: 100, cursor: "page2" } });
  expect(model.getState().conversations).toEqual([{ id: "a", title: "A" }]);
  expect(model.getState().agentId).toBe("a");
  expect(model.getState().nextConversationCursor).toBeNull();
});

it("retries the exact failed directory intent: Refresh stays a refresh", async () => {
  const fetchAgents = vi
    .fn()
    .mockResolvedValueOnce({
      entries: [{ agent: { id: "a", workspaceId: "w", title: "A" } }],
      pageInfo: { hasMore: true, nextCursor: "page2" },
    })
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({
      entries: [{ agent: { id: "b", workspaceId: "w", title: "B" } }],
      pageInfo: { hasMore: true, nextCursor: "page2" },
    })
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({
      entries: [{ agent: { id: "c", workspaceId: "w", title: "C" } }],
      pageInfo: { hasMore: false, nextCursor: null },
    });
  const model = openSessionBundleForm(
    { fetchAgents } as unknown as SessionBundleClient,
    "w",
    vi.fn(),
  );
  await model.loadConversations();
  await model.loadConversations();
  expect(model.getState()).toMatchObject({ errorSource: "directory", directory: "loaded" });
  await model.retry();
  expect(fetchAgents).toHaveBeenLastCalledWith({ page: { limit: 100 } });
  expect(model.getState().conversations.map((entry) => entry.id)).toEqual(["b"]);
  await model.loadMoreConversations();
  await model.retry();
  expect(fetchAgents).toHaveBeenLastCalledWith({ page: { limit: 100, cursor: "page2" } });
  expect(model.getState().conversations.map((entry) => entry.id)).toEqual(["b", "c"]);
  expect(model.getState().error).toBeNull();
});

it("a StrictMode cleanup/replay reactivates the model instead of leaving it inert", async () => {
  let resolveFirst!: (value: unknown) => void;
  const fetchAgents = vi
    .fn()
    .mockImplementationOnce(() => new Promise((done) => (resolveFirst = done)))
    .mockResolvedValueOnce({ entries: [{ agent: { id: "a", workspaceId: "w", title: "A" } }] });
  const model = openSessionBundleForm(
    { fetchAgents } as unknown as SessionBundleClient,
    "w",
    vi.fn(),
  );
  model.activate();
  const first = model.loadConversations();
  model.close();
  model.activate();
  expect(model.getState().busy).toBe(false);
  await model.loadConversations();
  resolveFirst({ entries: [{ agent: { id: "stale", workspaceId: "w", title: "Stale" } }] });
  await first;
  expect(model.getState()).toMatchObject({ directory: "loaded", busy: false });
  expect(model.getState().conversations).toEqual([{ id: "a", title: "A" }]);
});

it("select all/clear rewrites the exact preview, and Edit JSON keeps the pasted draft", async () => {
  const host = {
    fetchAgentTimeline: vi.fn(async () => ({
      agent: { workspaceId: "w", title: "A", provider: "claude", model: null },
      error: null,
      hasOlder: false,
      hasNewer: false,
      entries: [
        { timestamp: "t", item: { type: "user_message", text: "one" } },
        { timestamp: "t", item: { type: "user_message", text: "two" } },
      ],
    })),
  } as unknown as SessionBundleClient;
  const model = openSessionBundleForm(host, "w", vi.fn());
  model.setExportKind("transcript");
  model.setAgent("a");
  await model.prepareExport();
  model.setAllEntries(false);
  expect(JSON.parse(model.getState().preview!).transcript).toEqual([]);
  model.setAllEntries(true);
  expect(JSON.parse(model.getState().preview!).transcript).toHaveLength(2);
  expect(model.getState().selected).toEqual([0, 1]);

  model.setMode("import");
  model.setRaw(raw);
  model.previewImport();
  expect(model.getState().preview).not.toBeNull();
  model.editImport();
  expect(model.getState()).toMatchObject({ preview: null, raw, imported: false });
});

it("changing the export type preserves an unresolved directory failure and its retry", async () => {
  const model = openSessionBundleForm(null, "w", vi.fn());
  await model.loadConversations();
  const error = model.getState().error;
  model.setExportKind("transcript");
  expect(model.getState()).toMatchObject({ error, errorSource: "directory" });
  await model.retry();
  expect(model.getState().errorSource).toBe("directory");
});
