import { writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import {
  ConversationMemoryIndex,
  type IndexedConversationSource,
  type ConversationMemoryIndexPorts,
} from "./index.js";
import { memoryFixture } from "./memory.fixture.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).toReversed()) await close();
});
async function setup() {
  const h = memoryFixture();
  const root = await createTempDir("amble-memory-index-", { cleanup: "manual" });
  cleanup.push(() => removeTempDir(root));
  const file = path.join(root, "projection.sqlite");
  let now = 0;
  let listed = ["a"];
  const denied = new Set<string>();
  const source: IndexedConversationSource = {
    projectId: "project",
    conversationId: "a",
    revision: "source1",
    complete: true,
    rows: [
      {
        seq: 1,
        timestamp: "2026-10-27T00:00:00Z",
        role: "user",
        text: "Needle from an older conversation.",
      },
      {
        seq: 2,
        timestamp: "2026-10-27T00:01:00Z",
        role: "assistant",
        text: "Resolved needle with evidence.",
      },
      { seq: 3, timestamp: "2026-10-27T00:02:00Z", role: "reasoning", text: "hiddenreasoningonly" },
      { seq: 4, timestamp: "2026-10-27T00:03:00Z", role: "tool", text: "hiddentoolonly" },
    ],
  };
  const sources = new Map([
    ["project/a", source],
    [
      "other/b",
      {
        ...structuredClone(source),
        projectId: "other",
        conversationId: "b",
        rows: [{ ...source.rows[0], text: "foreign needle secret" }],
      },
    ],
  ]);
  const key = (projectId: string, id: string) => `${projectId}/${id}`;
  const ports: ConversationMemoryIndexPorts = {
    readConsent: async () => structuredClone(h.f.consent),
    listConversations: async () => ({ ids: listed, complete: true }),
    authorizeConversation: async (access, id) =>
      access.scope.kind === "project" &&
      sources.has(key(access.scope.projectId, id)) &&
      !denied.has(id),
    readConversation: async (access, id) =>
      structuredClone(
        sources.get(key(access.scope.kind === "project" ? access.scope.projectId : "", id))!,
      ),
    isCurrent: async (access, id, revision) =>
      access.scope.kind === "project" &&
      sources.get(key(access.scope.projectId, id))?.revision === revision,
    scanContent: h.ports.memoryChanges!.scanContent,
    now: () => now,
  };
  const index = new ConversationMemoryIndex(file, ports);
  cleanup.push(async () => index.dispose());
  return {
    ...h,
    index,
    ports,
    file,
    sources,
    source,
    denied,
    now: (next: number) => {
      now = next;
    },
    listed: (ids: string[]) => {
      listed = ids;
    },
  };
}
test("real FTS5 searches persisted cross-session user/assistant content with citations and complete coverage only when proven", async () => {
  const h = await setup();
  await h.index.indexConversation(h.owner, "a");
  const result = await h.index.search(h.access, "needle");
  expect(result.matches).toHaveLength(2);
  expect(result.matches[0]).toMatchObject({
    conversationId: "a",
    timestamp: "2026-10-27T00:00:00Z",
    seq: 1,
    source: "user",
  });
  expect(result.coverage).toEqual({ status: "complete", stale: false, truncated: false });
  expect((await h.index.search(h.access, "hiddenreasoningonly")).matches).toEqual([]);
  expect((await h.index.search(h.access, "hiddentoolonly")).matches).toEqual([]);
  h.index.dispose();
  const reopened = new ConversationMemoryIndex(h.file, h.ports);
  cleanup.push(async () => reopened.dispose());
  expect((await reopened.search(h.access, "needle")).matches).toHaveLength(2);
});
test("FTS index is default-policy gated, owner-indexed, Memory-Off aware and project isolated at query time", async () => {
  const h = await setup();
  h.f.consent.enabled = false;
  await expect(h.index.indexConversation(h.owner, "a")).rejects.toThrow("CONSENT_REQUIRED");
  h.f.consent.enabled = true;
  await expect(h.index.indexConversation(h.access, "a")).rejects.toThrow("DENIED");
  await h.index.indexConversation(h.owner, "a");
  await h.index.indexConversation(
    { ...h.owner, scope: { kind: "project", projectId: "other" } },
    "b",
  );
  h.listed(["a", "b"]);
  const result = await h.index.search(h.access, "needle");
  expect(result.matches.map((row) => row.conversationId)).toEqual(["a", "a"]);
  expect(JSON.stringify(result)).not.toContain("foreign");
  h.f.memoryEnabled = false;
  await expect(h.index.search(h.access, "needle")).rejects.toThrow("MEMORY_OFF");
});
test("canonical revision changes and revoked visibility purge stale projection rows", async () => {
  const h = await setup();
  await h.index.indexConversation(h.owner, "a");
  h.source.revision = "newer";
  expect((await h.index.search(h.access, "needle")).coverage).toMatchObject({
    status: "unavailable",
    stale: true,
  });
  h.source.revision = "source1";
  expect((await h.index.search(h.access, "needle")).matches).toEqual([]);
  await h.index.indexConversation(h.owner, "a");
  h.denied.add("a");
  expect((await h.index.search(h.access, "needle")).matches).toEqual([]);
  h.denied.clear();
  expect((await h.index.search(h.access, "needle")).matches).toEqual([]);
});
test("host deletion/revocation cleanup works with Memory Off; retention and partial sources remain explicit", async () => {
  const h = await setup();
  h.source.complete = false;
  await h.index.indexConversation(h.owner, "a");
  expect((await h.index.search(h.access, "needle")).coverage.status).toBe("partial");
  h.f.memoryEnabled = false;
  h.sources.delete("project/a");
  await h.index.reconcile(h.owner);
  await h.index.forgetConversation(h.owner, "a");
  h.f.memoryEnabled = true;
  h.sources.set("project/a", h.source);
  expect((await h.index.search(h.access, "needle")).coverage.status).toBe("unavailable");
  await h.index.indexConversation(h.owner, "a");
  h.now(91 * 86400000);
  expect((await h.index.search(h.access, "needle")).coverage.status).toBe("unavailable");
});
test("scanner remains advisory; revocation during scanning removes outgoing results and clears indexed content", async () => {
  const h = await setup();
  h.f.scan = {
    findings: [{ kind: "injection", message: "Review content", index: 0, length: 3 }],
    severity: "block-recommended",
  };
  await h.index.indexConversation(h.owner, "a");
  expect((await h.index.search(h.access, "needle")).matches[0].scan.severity).toBe(
    "block-recommended",
  );
  h.f.scanHook = () => {
    h.denied.add("a");
  };
  expect((await h.index.search(h.access, "needle")).matches).toEqual([]);
});
test("foreign databases fail closed, FTS operators are literalized and cancelled calls return no snippets", async () => {
  const h = await setup();
  await h.index.indexConversation(h.owner, "a");
  expect((await h.index.search(h.access, 'needle OR "foreign"')).matches).toEqual([]);
  const abort = new AbortController();
  abort.abort();
  await expect(h.index.search(h.access, "needle", abort.signal)).rejects.toThrow("CANCELLED");
  const foreign = path.join(path.dirname(h.file), "foreign.db");
  await writeFile(foreign, "foreign content");
  expect(() => new ConversationMemoryIndex(foreign, h.ports)).toThrow("UNAVAILABLE");
});
test("a mismatched canonical source binding cannot be indexed under the caller's project", async () => {
  const h = await setup();
  h.source.projectId = "other";
  await expect(h.index.indexConversation(h.owner, "a")).rejects.toThrow("DENIED");
  h.source.projectId = "project";
  expect((await h.index.search(h.access, "needle")).coverage.status).toBe("unavailable");
});
