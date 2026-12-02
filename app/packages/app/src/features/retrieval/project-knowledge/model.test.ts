import { expect, test, vi } from "vitest";
import { isKnowledgePath } from "@/features/knowledge-and-memory/project-memory/contracts";
import { setMemoryKnowledgeVisibility } from "@/features/knowledge-and-memory/project-memory/visibility";
import { openProjectKnowledge } from "./model";
import { searchProjectKnowledge, type KnowledgeClient } from "./search";

function clientFixture() {
  let revision = "actual-read-r1";
  const readFile = vi.fn(
    async (_cwd: string, path: string, _request?: string, _maxBytes?: number) => {
      if (path === "denied.md") throw new Error("outside symlink or grant denied: private path");
      const text = "First line\nA durable requirement is project isolation.\nAnother requirement.";
      return {
        kind: "text",
        size: text.length,
        bytes: new TextEncoder().encode(text),
        revision,
        modifiedAt: "2026-10-08",
        path,
      };
    },
  );
  return {
    client: { readFile } as unknown as KnowledgeClient,
    readFile,
    setRevision: (value: string) => {
      revision = value;
    },
  };
}

test("search reads only explicit documents, with exact source lines and actual revisions", async () => {
  const f = clientFixture();
  const result = await searchProjectKnowledge(
    f.client,
    "approved",
    ["docs/requirements.md", "denied.md"],
    "requirement",
  );
  expect(result.passages).toEqual([
    expect.objectContaining({ path: "docs/requirements.md", line: 2, revision: "actual-read-r1" }),
    expect.objectContaining({ path: "docs/requirements.md", line: 3, revision: "actual-read-r1" }),
  ]);
  expect(result.unavailable).toEqual(["denied.md"]);
  expect(f.readFile).toHaveBeenCalledWith("approved", "docs/requirements.md", undefined, 65536);
  expect(JSON.stringify(result)).not.toContain("private path");
});

test("path traversal, absolute paths, secrets, oversize and absent revisions fail closed", async () => {
  const f = clientFixture();
  for (const path of [
    "../../secret.md",
    "/home/source.md",
    "C:/doc.md",
    "docs\\doc.md",
    "docs//doc.md",
    ".env",
    ".git/doc.md",
    "docs/credentials.md",
  ])
    expect(isKnowledgePath(path), path).toBe(false);
  await expect(searchProjectKnowledge(f.client, "approved", ["../../a.md"], "a")).rejects.toThrow();
  expect(f.readFile).not.toHaveBeenCalled();
  f.readFile.mockResolvedValueOnce({
    kind: "text",
    size: 65537,
    bytes: new Uint8Array(1),
    revision: "large",
    modifiedAt: "date",
    path: "large.md",
  });
  expect(
    (await searchProjectKnowledge(f.client, "approved", ["large.md"], "a")).unavailable,
  ).toEqual(["large.md"]);
  f.setRevision("");
  expect(
    (await searchProjectKnowledge(f.client, "approved", ["readme.md"], "a")).unavailable,
  ).toEqual(["readme.md"]);
});

test("selected passages reauthorize at insertion; changed, deleted and revoked sources never insert", async () => {
  const f = clientFixture();
  const model = openProjectKnowledge("approved");
  model.configure({ active: true, client: f.client, paths: ["readme.md"] });
  model.setQuery("isolation");
  await model.search();
  model.select(0);
  const use = vi.fn(async () => {});
  await model.useSelected(use);
  expect(use.mock.calls[0]).toEqual([
    { files: [], text: expect.stringContaining("[readme.md:2; read revision actual-read-r1") },
  ]);
  f.setRevision("changed");
  await model.useSelected(use);
  expect(use).toHaveBeenCalledTimes(1);
  expect(model.getState().error).toBe("PROJECT_KNOWLEDGE_CHANGED_OR_UNAVAILABLE");
  f.readFile.mockRejectedValueOnce(new Error("deleted or permission revoked"));
  await model.useSelected(use);
  expect(use).toHaveBeenCalledTimes(1);
  model.configure({ active: false, client: null, paths: [] });
  await model.useSelected(use);
  expect(use).toHaveBeenCalledTimes(1);
  expect(model.getState().passages).toEqual([]);
});

test("long-line excerpts include the actual matching text within the passage bound", async () => {
  const f = clientFixture();
  const text = "a".repeat(4000) + "matched requirement" + "z".repeat(2000);
  f.readFile.mockResolvedValueOnce({
    kind: "text",
    bytes: new TextEncoder().encode(text),
    size: text.length,
    revision: "read-r",
    modifiedAt: "date",
    path: "long.md",
  });
  const result = await searchProjectKnowledge(
    f.client,
    "approved",
    ["long.md"],
    "matched requirement",
  );
  expect(result.passages[0]!.text).toContain("matched requirement");
  expect(result.passages[0]!.text.length).toBeLessThanOrEqual(1200);
  expect(result.passages[0]!.line).toBe(1);
});

test("bounded results and cancelled reads stop subsequent document access", async () => {
  const f = clientFixture();
  const text = Array.from({ length: 80 }, () => "match").join("\n");
  f.readFile.mockResolvedValueOnce({
    kind: "text",
    bytes: new TextEncoder().encode(text),
    size: text.length,
    revision: "r",
    modifiedAt: "date",
    path: "a.md",
  });
  const result = await searchProjectKnowledge(f.client, "project", ["a.md", "b.md"], "match");
  expect(result.passages).toHaveLength(30);
  expect(result.limited).toBe(true);
  expect(f.readFile).toHaveBeenCalledTimes(1);
  let current = true;
  f.readFile.mockImplementationOnce(async () => {
    current = false;
    return {
      kind: "text",
      bytes: new TextEncoder().encode("match"),
      size: 5,
      revision: "r",
      modifiedAt: "date",
      path: "a.md",
    };
  });
  const cancelled = await searchProjectKnowledge(
    f.client,
    "project",
    ["a.md", "b.md"],
    "match",
    () => current,
  );
  expect(cancelled.passages).toEqual([]);
  expect(f.readFile).toHaveBeenCalledTimes(2);
});

test("source removal and late replies retain query but discard passages", async () => {
  const f = clientFixture();
  const model = openProjectKnowledge("project");
  let resolve!: (value: Awaited<ReturnType<typeof f.readFile>>) => void;
  f.readFile.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  model.configure({ active: true, client: f.client, paths: ["readme.md"] });
  model.setQuery("requirement");
  const request = model.search();
  model.configure({ active: true, client: f.client, paths: [] });
  resolve({
    kind: "text",
    bytes: new TextEncoder().encode("requirement"),
    size: 11,
    revision: "old",
    modifiedAt: "date",
    path: "readme.md",
  });
  await request;
  expect(model.getState().passages).toEqual([]);
  expect(model.getState().query).toBe("requirement");
});

test("section visibility cancels search and recall while preserving completed selections and input", async () => {
  const f = clientFixture();
  const model = openProjectKnowledge("project");
  const memory = { setVisible: vi.fn() };
  model.configure({ active: true, client: f.client, paths: ["readme.md"] });
  setMemoryKnowledgeVisibility(memory, model, true, "knowledge");
  model.setQuery("requirement");
  model.setDocumentDraft("docs/unsaved.md");
  await model.search();
  model.select(0);
  const passages = model.getState().passages;
  let resolve!: (value: Awaited<ReturnType<typeof f.readFile>>) => void;
  f.readFile.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const onUse = vi.fn(async () => {});
  const recall = model.useSelected(onUse);
  setMemoryKnowledgeVisibility(memory, model, true, "references");
  resolve({
    kind: "text",
    bytes: new TextEncoder().encode("requirement"),
    size: 11,
    revision: "actual-read-r1",
    modifiedAt: "date",
    path: "readme.md",
  });
  await recall;
  const reads = f.readFile.mock.calls.length;
  await model.search();
  await model.useSelected(onUse);
  expect(f.readFile).toHaveBeenCalledTimes(reads);
  expect(onUse).not.toHaveBeenCalled();
  setMemoryKnowledgeVisibility(memory, model, true, "knowledge");
  expect(model.getState().passages).toEqual(passages);
  expect(model.getState().selected).toEqual([0]);
  expect(model.getState().query).toBe("requirement");
  expect(model.getState().documentDraft).toBe("docs/unsaved.md");
  f.readFile.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const search = model.search();
  setMemoryKnowledgeVisibility(memory, model, true, "connections");
  resolve({
    kind: "text",
    bytes: new TextEncoder().encode("requirement"),
    size: 11,
    revision: "late",
    modifiedAt: "date",
    path: "readme.md",
  });
  await search;
  expect(model.getState().passages).toEqual([]);
  expect(model.getState().searched).toBe(false);
  expect(model.getState().query).toBe("requirement");
});
