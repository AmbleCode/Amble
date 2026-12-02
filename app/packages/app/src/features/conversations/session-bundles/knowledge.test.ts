import { describe, expect, it, vi } from "vitest";
import {
  loadBundleKnowledge,
  destinationMemoryRepository,
  previewKnowledgeImport,
  selectBundleKnowledge,
  type BundleKnowledgeDependencies,
} from "./knowledge";
import { sealKnowledgeRecord, type PortableKnowledgeRecord } from "./knowledge-format";
import { parseSessionBundle, serializeSessionBundle, type SessionBundle } from "./format";

const now = "2026-10-24T12:00:00.000Z";
function fixture() {
  let current = true;
  let revision = "brief-r1";
  let sourceRevision = "source-r1";
  let denied = false;
  const brief = {
    owner: "amble-project-brief",
    version: 1,
    recall: true,
    blockedConversations: [] as string[],
    decisions: [
      {
        id: "d",
        kind: "decision",
        title: "Keep drafts",
        text: "Preserve drafts through reconnect",
        recall: true,
        createdAt: now,
        updatedAt: now,
        origin: {
          conversationId: "original-conversation",
          provider: "claude",
          method: "explicit-save",
        },
      },
    ],
    documents: ["docs/transport.md"],
  };
  const readFile = vi.fn(async (_cwd: string, path: string) => {
    if (denied) throw new Error("DENIED");
    const bytes = new TextEncoder().encode(
      path === ".lyre/project-brief.json"
        ? JSON.stringify(brief)
        : "# Transport decisions\nKeep current grants",
    );
    return {
      bytes,
      kind: "text",
      size: bytes.length,
      revision: path === ".lyre/project-brief.json" ? revision : sourceRevision,
      modifiedAt: now,
    };
  });
  const client = {
    fetchAgentTimeline: vi.fn(async () => ({
      agent: { id: "a", provider: "codex", workspaceId: "w", cwd: "C:/fixture" },
      entries: [],
    })),
    listDirectory: vi.fn(async (_cwd: string, path: string) => ({
      entries:
        path === "."
          ? [{ name: ".lyre", kind: "directory" }]
          : [{ name: "project-brief.json", kind: "file" }],
    })),
    readFile,
    writeFile: vi.fn(
      async (input: { content: string; expectedRevision?: string; expectedModifiedAt: string }) => {
        if (denied) throw new Error("DENIED");
        if (input.expectedRevision !== revision || input.expectedModifiedAt !== now)
          throw new Error("PROJECT_BRIEF_CONFLICT");
        Object.assign(brief, JSON.parse(input.content));
        revision += "-saved";
        return { status: "written", modifiedAt: now };
      },
    ),
    createFileEntry: vi.fn(),
  };
  const deps = {
    computerId: "computer",
    projectId: "project",
    workspaceId: "w",
    cwd: "C:/fixture",
    client,
    isCurrent: () => current,
  } as unknown as BundleKnowledgeDependencies;
  return {
    deps,
    brief,
    client,
    revoke: () => {
      current = false;
    },
    deny: () => {
      denied = true;
    },
    edit: () => {
      revision = "brief-r2";
    },
    editSource: () => {
      sourceRevision = "source-r2";
    },
  };
}
function bundle(record: PortableKnowledgeRecord): SessionBundle {
  return {
    format: "amble-session-reference",
    version: 2,
    purpose: "human-review-only",
    exportedAt: now,
    title: "Selected knowledge",
    provider: "claude",
    model: null,
    transcript: [],
    selection: { partial: true, description: "Selected decisions only" },
    workingTreeDiff: null,
    verification: [],
    redactions: 0,
    knowledge: { records: [record], omissions: ["Native history omitted"] },
  };
}
describe("selected portable knowledge", () => {
  it("keeps the canonical destination snapshot owner while enforcing revision and current authority", async () => {
    const f = fixture();
    const repository = await destinationMemoryRepository(f.deps, "a");
    const original = await repository.load();
    const template = original.brief.decisions[0];
    if (!template) throw new Error("Missing fixture decision");
    const next = {
      ...original.brief,
      decisions: [
        ...original.brief.decisions,
        {
          ...template,
          id: "imported",
          title: "Edited title",
          text: "Exact edited bytes",
        },
      ],
    };
    await expect(repository.save(next, structuredClone(original))).rejects.toThrow(
      "PROJECT_BRIEF_CONFLICT",
    );
    expect(f.client.writeFile).not.toHaveBeenCalled();
    const saved = await repository.save(next, original);
    expect(saved.brief.decisions.at(-1)).toMatchObject({
      id: "imported",
      title: "Edited title",
      text: "Exact edited bytes",
    });
    expect(f.client.writeFile).toHaveBeenCalledOnce();
    expect(f.client.writeFile).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedRevision: original.revision,
        expectedModifiedAt: now,
      }),
    );
    f.edit();
    await expect(repository.save(next, saved)).rejects.toThrow("PROJECT_BRIEF_CONFLICT");
    expect(f.client.writeFile).toHaveBeenCalledOnce();
    f.revoke();
    await expect(repository.save(next, saved)).rejects.toThrow("SESSION_KNOWLEDGE_UNAVAILABLE");
    expect(f.client.writeFile).toHaveBeenCalledOnce();
  });
  it("rechecks the registered destination timeline before writing a retained snapshot", async () => {
    const f = fixture();
    const repository = await destinationMemoryRepository(f.deps, "a");
    const original = await repository.load();
    f.client.fetchAgentTimeline.mockResolvedValue({
      agent: { id: "a", provider: "codex", workspaceId: "another-workspace", cwd: "C:/fixture" },
      entries: [],
    });
    await expect(repository.save(original.brief, original)).rejects.toThrow(
      "SESSION_KNOWLEDGE_SCOPE_CHANGED",
    );
    expect(f.client.writeFile).not.toHaveBeenCalled();
  });
  it.each(["retired scope", "moved destination"] as const)(
    "does not dispatch a mutation after %s changes during canonical validation",
    async (change) => {
      const f = fixture();
      const repository = await destinationMemoryRepository(f.deps, "a");
      const original = await repository.load();
      const decision = original.brief.decisions[0];
      if (!decision) throw new Error("Missing fixture decision");
      const next = { ...original.brief, decisions: [{ ...decision, title: "Reviewed edit" }] };
      let entered!: () => void;
      let release!: () => void;
      const started = new Promise<void>((resolve) => {
        entered = resolve;
      });
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      const read = f.client.readFile.getMockImplementation();
      if (!read) throw new Error("Missing fixture read");
      f.client.readFile.mockImplementationOnce(async (cwd, path) => {
        const value = await read(cwd, path);
        entered();
        await held;
        return value;
      });
      const expected =
        change === "retired scope"
          ? "SESSION_KNOWLEDGE_UNAVAILABLE"
          : "SESSION_KNOWLEDGE_SCOPE_CHANGED";
      const saving = expect(repository.save(next, original)).rejects.toThrow(expected);
      try {
        await started;
        if (change === "retired scope") f.revoke();
        else
          f.client.fetchAgentTimeline.mockResolvedValue({
            agent: {
              id: "a",
              provider: "codex",
              workspaceId: "another-workspace",
              cwd: "C:/fixture",
            },
            entries: [],
          });
      } finally {
        release();
      }
      await saving;
      expect(f.client.writeFile).not.toHaveBeenCalled();
      expect(f.client.createFileEntry).not.toHaveBeenCalled();
    },
  );
  it("loads only existing Memory and selected Knowledge, with explicit origin/revision/trust", async () => {
    const { deps, client } = fixture();
    const loaded = await loadBundleKnowledge(deps, "a");
    expect(loaded.records).toHaveLength(2);
    expect(loaded.records[0]).toMatchObject({
      kind: "decision",
      trust: "unreviewed-reference",
      revision: "brief-r1",
      origin: { provider: "claude", conversationId: "original-conversation" },
    });
    const selected = await selectBundleKnowledge(deps, loaded, [loaded.records[0].identity]);
    expect(selected.records).toHaveLength(1);
    expect(selected.omissions).toContain("1 available records were not selected");
    expect(client.writeFile).not.toHaveBeenCalled();
  });
  it("refuses stale decisions, changed source references and revoked authority", async () => {
    const first = fixture();
    const loaded = await loadBundleKnowledge(first.deps, "a");
    first.edit();
    await expect(
      selectBundleKnowledge(first.deps, loaded, [loaded.records[0].identity]),
    ).rejects.toThrow("SESSION_KNOWLEDGE_CHANGED_RELOAD");
    const second = fixture();
    const sources = await loadBundleKnowledge(second.deps, "a");
    second.editSource();
    await expect(
      selectBundleKnowledge(second.deps, sources, [sources.records[1].identity]),
    ).rejects.toThrow("SESSION_KNOWLEDGE_CHANGED_RELOAD");
    second.revoke();
    await expect(previewKnowledgeImport(second.deps, "a", sources.records[0])).rejects.toThrow(
      "SESSION_KNOWLEDGE_UNAVAILABLE",
    );
  });
  it("respects recall and blocked contributions without falling back to another store", async () => {
    const off = fixture();
    off.brief.recall = false;
    await expect(loadBundleKnowledge(off.deps, "a")).rejects.toThrow(
      "SESSION_KNOWLEDGE_RECALL_DISABLED",
    );
    const blocked = fixture();
    blocked.brief.blockedConversations.push("a");
    await expect(loadBundleKnowledge(blocked.deps, "a")).rejects.toThrow(
      "SESSION_KNOWLEDGE_RECALL_DISABLED",
    );
    const denied = fixture();
    denied.deny();
    await expect(loadBundleKnowledge(denied.deps, "a")).rejects.toThrow("DENIED");
    expect(denied.client.writeFile).not.toHaveBeenCalled();
  });
  it("round trips selected records across providers and rejects altered identity, trust and native handles", async () => {
    const { deps } = fixture();
    const loaded = await loadBundleKnowledge(deps, "a");
    const original = bundle(loaded.records[0]);
    const portable = parseSessionBundle(serializeSessionBundle(original));
    expect(portable).toEqual(original);
    const altered = structuredClone(original);
    if (altered.version !== 2) throw new Error("fixture");
    altered.knowledge.records[0].origin.projectId = "another-project";
    expect(() => parseSessionBundle(JSON.stringify(altered))).toThrow("Invalid session bundle");
    altered.knowledge.records[0].trust = "trusted-executable" as never;
    expect(() => parseSessionBundle(JSON.stringify(altered))).toThrow("Invalid session bundle");
    expect(() =>
      parseSessionBundle(JSON.stringify({ ...original, resumeFrom: "native-session" })),
    ).toThrow("Invalid session bundle");
  });
  it("previews foreign/missing sources truthfully and preserves withdrawal and supersession", async () => {
    const { deps } = fixture();
    const { records } = await loadBundleKnowledge(deps, "a");
    const { identity: _identity, ...record } = records[0];
    const foreign = sealKnowledgeRecord({
      ...record,
      origin: { ...record.origin, computerId: "another-computer" },
    });
    expect(await previewKnowledgeImport(deps, "a", foreign)).toMatchObject({
      source: "foreign",
      canPropose: true,
    });
    const withdrawn = sealKnowledgeRecord({ ...record, status: "withdrawn" });
    expect(await previewKnowledgeImport(deps, "a", withdrawn)).toMatchObject({ canPropose: false });
    const superseded = sealKnowledgeRecord({
      ...record,
      status: "superseded",
      supersededBy: "new-decision",
    });
    const parsed = parseSessionBundle(serializeSessionBundle(bundle(superseded)));
    expect(parsed.version === 2 && parsed.knowledge.records[0].supersededBy).toBe("new-decision");
    expect(await previewKnowledgeImport(deps, "a", superseded)).toMatchObject({
      canPropose: false,
    });
  });
  it("does not describe a destination same-path document as the original foreign source", async () => {
    const { deps } = fixture();
    const { records } = await loadBundleKnowledge(deps, "a");
    const source = records.find((item) => item.kind === "source")!;
    const { identity: _identity, ...record } = source;
    const foreign = sealKnowledgeRecord({
      ...record,
      origin: { ...record.origin, workspaceId: "another-workspace" },
    });
    expect(await previewKnowledgeImport(deps, "a", foreign)).toMatchObject({
      source: "foreign",
      canPropose: false,
    });
  });
  it("keeps portable checksums independent of locale collation and JSON key order", async () => {
    const { deps } = fixture();
    const { records } = await loadBundleKnowledge(deps, "a");
    const { identity, ...record } = records[0];
    const locale = vi.spyOn(String.prototype, "localeCompare").mockImplementation(() => -1);
    try {
      const reordered = Object.fromEntries(Object.entries(record).toReversed()) as typeof record;
      expect(sealKnowledgeRecord(reordered).identity).toBe(identity);
      expect(
        sealKnowledgeRecord({
          ...record,
          origin: { ...record.origin, computerId: "another-computer" },
        }).identity,
      ).not.toBe(identity);
    } finally {
      locale.mockRestore();
    }
  });
  it("fails closed when an unterminated key consumes required portable metadata", async () => {
    const { deps } = fixture();
    const { records } = await loadBundleKnowledge(deps, "a");
    const { identity: _identity, ...record } = records[0];
    const key = sealKnowledgeRecord({
      ...record,
      text: "-----BEGIN PRIVATE KEY-----\nprivate payload without an end marker",
    });
    expect(() => serializeSessionBundle(bundle(key))).toThrow("Invalid session bundle");
    expect(() => parseSessionBundle(JSON.stringify(bundle(key)))).toThrow("Invalid session bundle");
  });
});
