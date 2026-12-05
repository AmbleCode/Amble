import { expect, test, vi } from "vitest";
import { emptyBrief, BriefSchema, type Decision } from "./brief";
import { openProjectMemory } from "./model";
import { projectBriefRepository, type ProjectMemoryClient } from "./repository";
import {
  mergeRepositoryDecisions,
  RepositoryMemorySchema,
  scopedProjectMemoryRepository,
} from "./repository-memory";

const main = "C:/repo";
const a = "C:/linked-a";
const b = "C:/linked-b";
const other = "C:/unrelated";
const time = "2026-10-23T01:00:00.000Z";
const decision = (id = "storage", text = "Use the project gateway."): Decision => ({
  id,
  title: "Storage",
  kind: "decision",
  text,
  recall: true,
  createdAt: time,
  updatedAt: time,
  origin: { conversationId: "author-a", provider: "claude", method: "explicit-save" },
});
const entry = (id: string, savedAt = time) => ({
  decision: decision(id),
  provenance: {
    sourceWorktree: "linked-a",
    authorAgent: "author-a",
    savedAt,
    basedOnRevision: "r1",
  },
});
const repositoryDocument = (entries = [entry("shared")]) => ({
  owner: "amble-repository-memory",
  version: 1,
  entries,
});

function gateway() {
  const links = new Map([
    [main, main],
    [a, main],
    [b, main],
    [other, other],
  ]);
  const denied = new Set<string>();
  const files = new Map<string, { text: string; revision: string }>();
  let revision = 0;
  const fileKey = (cwd: string, name: string) => `${cwd}/${name}`;
  const put = (cwd: string, name: string, value: unknown, raw = false) => {
    files.set(fileKey(cwd, name), {
      text: raw ? String(value) : JSON.stringify(value),
      revision: `r${++revision}`,
    });
  };
  const allowed = (cwd: string) => {
    if (denied.has(cwd) || !links.has(cwd)) throw new Error("denied private absolute path");
  };
  const getCheckoutStatus = vi.fn(async (cwd: string) => ({
    isGit: links.has(cwd),
    repoRoot: links.has(cwd) ? cwd : null,
    mainRepoRoot: links.get(cwd) ?? null,
    error: null,
  }));
  const listDirectory = vi.fn(async (cwd: string, path: string) => {
    allowed(cwd);
    return {
      entries:
        path === "."
          ? [{ name: ".amble", kind: "directory" }]
          : [...files.keys()]
              .filter((key) => key.startsWith(`${cwd}/.amble/`))
              .map((key) => ({ name: key.slice(`${cwd}/.amble/`.length), kind: "file" })),
    };
  });
  const readFile = vi.fn(async (cwd: string, path: string) => {
    allowed(cwd);
    const file = files.get(fileKey(cwd, path));
    if (!file) throw new Error("missing");
    const bytes = new TextEncoder().encode(file.text);
    return { kind: "text", bytes, size: bytes.length, revision: file.revision, modifiedAt: time };
  });
  const createFileEntry = vi.fn(
    async (input: { cwd: string; parentPath: string; name: string; kind: string }) => {
      allowed(input.cwd);
      if (input.kind === "directory") return { success: true };
      const path = `${input.parentPath}/${input.name}`;
      if (files.has(fileKey(input.cwd, path))) return { success: false };
      put(input.cwd, path, "", true);
      return { success: true };
    },
  );
  const writeFile = vi.fn(
    async (input: {
      cwd: string;
      path: string;
      content: string;
      expectedRevision: string;
      expectedModifiedAt: string;
    }) => {
      allowed(input.cwd);
      if (
        files.get(fileKey(input.cwd, input.path))?.revision !== input.expectedRevision ||
        input.expectedModifiedAt !== time
      )
        return { status: "conflict" };
      put(input.cwd, input.path, input.content, true);
      return { status: "written" };
    },
  );
  const client = {
    listDirectory,
    readFile,
    createFileEntry,
    writeFile,
    getCheckoutStatus,
  } as unknown as ProjectMemoryClient;
  return {
    client,
    links,
    denied,
    files,
    put,
    getCheckoutStatus,
    writeFile,
    readFile,
    get: (cwd: string, path: string) => JSON.parse(files.get(fileKey(cwd, path))!.text),
    repository: (cwd = a, author: string | null = "author-a") =>
      scopedProjectMemoryRepository(client, cwd, () => author),
  };
}

test("missing scope preserves the v1 default, schema, provenance and previous-client writes", async () => {
  const f = gateway();
  const original = { ...emptyBrief(), decisions: [decision()], documents: ["docs/guide.md"] };
  f.put(a, ".amble/project-brief.json", original);
  const repository = f.repository();
  const before = await repository.load();
  expect(before.scope).toBe("worktree");
  expect(before.brief).toEqual(original);
  expect(f.getCheckoutStatus).not.toHaveBeenCalled();
  await repository.save({ ...before.brief, recall: false }, before);
  expect(BriefSchema.parse(f.get(a, ".amble/project-brief.json"))).toEqual({
    ...original,
    recall: false,
  });
  expect([...f.files.keys()]).toEqual([`${a}/.amble/project-brief.json`]);
  const legacy = projectBriefRepository(f.client, a);
  const oldClientRead = await legacy.load();
  await legacy.save({ ...oldClientRead.brief, recall: true }, oldClientRead);
  expect((await repository.load()).brief).toEqual(original);
});

test.each([a, b, main])(
  "linked checkout %s shares the host common-dir owner and keeps author provenance",
  async (cwd) => {
    const f = gateway();
    f.put(main, ".amble/repository-brief.json", repositoryDocument());
    const repository = f.repository(cwd);
    const shared = await repository.setScope!("repository", await repository.load());
    expect(shared.brief.decisions[0]!.text).toBe("Use the project gateway.");
    expect(shared.sources?.[shared.brief.decisions[0]!.id]).toEqual(entry("shared").provenance);
    expect(f.getCheckoutStatus).toHaveBeenCalledWith(cwd);
    expect(f.readFile).toHaveBeenCalledWith(
      main,
      ".amble/repository-brief.json",
      undefined,
      128 * 1024,
    );
  },
);

test.each(["non-git", "older-host", "missing-main", "different-main", "denied-main"])(
  "repository opt-in fails closed for %s, with no preference or legacy mutation",
  async (variant) => {
    const f = gateway();
    if (variant === "non-git") f.links.delete(a);
    if (variant === "older-host") delete f.client.getCheckoutStatus;
    if (variant === "missing-main") f.links.set(a, "C:/missing");
    if (variant === "different-main") f.links.set(main, other);
    if (variant === "denied-main") f.denied.add(main);
    // Non-Git project files can still be authorized by the filesystem owner.
    if (variant === "non-git")
      f.getCheckoutStatus.mockResolvedValueOnce({
        isGit: false,
        repoRoot: null,
        mainRepoRoot: null,
        error: null,
      });
    if (variant === "non-git") f.links.set(a, main);
    const repository = f.repository();
    await expect(repository.setScope!("repository", await repository.load())).rejects.toThrow();
    expect(f.writeFile).not.toHaveBeenCalled();
    expect(f.files.size).toBe(0);
  },
);

test("unrelated repository remains isolated; removing a source worktree preserves shared memory", async () => {
  const f = gateway();
  f.put(main, ".amble/repository-brief.json", repositoryDocument());
  f.links.delete(a);
  const unrelated = f.repository(other);
  expect((await unrelated.setScope!("repository", await unrelated.load())).brief.decisions).toEqual(
    [],
  );
  const linked = f.repository(b);
  const result = await linked.setScope!("repository", await linked.load());
  expect(result.brief.decisions).toHaveLength(1);
  expect(Object.values(result.sources!)[0]!.sourceWorktree).toBe("linked-a");
});

test("local wins; newest explicit decision wins within repository without discarding older bytes", () => {
  const older = entry("older");
  const newer = entry("newer", "2026-10-23T02:00:00.000Z");
  for (const entries of [
    [older, newer],
    [newer, older],
  ]) {
    expect(mergeRepositoryDecisions([], entries).decisions[0]!.id).toBe("repository:newer");
    const result = mergeRepositoryDecisions([decision("local", "Local override")], entries);
    expect(result.decisions.map((value) => value.text)).toEqual(["Local override"]);
    expect(result.superseded).toBe(2);
    expect(entries).toHaveLength(2);
  }
});

test("display ID collisions never retarget a local decision to shared storage", async () => {
  const f = gateway();
  const local = { ...decision("repository:shared"), title: "Local topic" };
  f.put(a, ".amble/project-brief.json", { ...emptyBrief(), decisions: [local] });
  f.put(main, ".amble/repository-brief.json", repositoryDocument());
  const repository = f.repository();
  const read = await repository.setScope!("repository", await repository.load());
  expect(new Set(read.brief.decisions.map((value) => value.id)).size).toBe(2);
  await repository.save(
    { ...read.brief, decisions: read.brief.decisions.filter((value) => value.id !== local.id) },
    read,
  );
  expect(f.get(a, ".amble/project-brief.json").decisions).toEqual([]);
  expect(f.get(main, ".amble/repository-brief.json").entries).toHaveLength(1);
});

test.each(["decision", "convention", "question"] as const)(
  "only explicitly stable kinds can be shared: %s",
  async (kind) => {
    const f = gateway();
    const repository = f.repository(a, null);
    const before = await repository.setScope!("repository", await repository.load());
    const next = { ...before.brief, decisions: [{ ...decision("new"), kind }] };
    if (kind === "question") {
      await expect(repository.save(next, before)).rejects.toThrow(
        "PROJECT_BRIEF_STABLE_DECISIONS_ONLY",
      );
      expect(f.files.has(`${main}/.amble/repository-brief.json`)).toBe(false);
    } else {
      const result = await repository.save(next, before);
      const saved = RepositoryMemorySchema.parse(f.get(main, ".amble/repository-brief.json"));
      expect(saved.entries[0]!.provenance).toMatchObject({
        sourceWorktree: "linked-a",
        authorAgent: null,
        basedOnRevision: null,
      });
      expect(result.repositoryRevision).toBeTruthy();
      expect(f.files.has(`${a}/.amble/project-brief.json`)).toBe(false);
    }
  },
);

test.each(["local", "shared", "scope", "link"])(
  "stale %s snapshot refuses shared saves",
  async (changed) => {
    const f = gateway();
    const repository = f.repository();
    const before = await repository.setScope!("repository", await repository.load());
    if (changed === "local") f.put(a, ".amble/project-brief.json", emptyBrief());
    if (changed === "shared") f.put(main, ".amble/repository-brief.json", repositoryDocument());
    if (changed === "scope")
      f.put(a, ".amble/memory-scope.json", {
        owner: "amble-memory-scope",
        version: 1,
        scope: "off",
      });
    if (changed === "link") f.links.set(a, other);
    const writes = f.writeFile.mock.calls.length;
    await expect(
      repository.save({ ...before.brief, decisions: [decision()] }, before),
    ).rejects.toThrow("PROJECT_BRIEF_CONFLICT");
    expect(f.writeFile).toHaveBeenCalledTimes(writes);
  },
);

test("new clients with repository opt-in coexist with unchanged legacy worktree clients", async () => {
  const f = gateway();
  const repository = f.repository();
  await repository.setScope!("repository", await repository.load());
  const legacy = projectBriefRepository(f.client, a);
  const legacySnapshot = await legacy.load();
  await legacy.save({ ...legacySnapshot.brief, decisions: [decision("local")] }, legacySnapshot);
  const result = await repository.load();
  expect(result.scope).toBe("repository");
  expect(result.brief.decisions[0]!.id).toBe("local");
  expect(BriefSchema.parse(f.get(a, ".amble/project-brief.json")).decisions).toHaveLength(1);
});

test.each(["off", "unavailable"])(
  "%s retains drafts, entries and Knowledge metadata, with explicit worktree recovery",
  async (condition) => {
    const f = gateway();
    f.put(a, ".amble/project-brief.json", { ...emptyBrief(), decisions: [decision()] });
    const model = openProjectMemory(a);
    model.configure({ active: true, client: f.client, conversationId: "agent" });
    await model.load();
    model.setDraft({ title: "Unfinished", text: "Keep this draft" });
    await model.setScope(condition === "off" ? "off" : "repository");
    if (condition === "unavailable") {
      f.denied.add(main);
      await model.load();
      expect(model.getState().repositoryError).toBe("PROJECT_BRIEF_REPOSITORY_UNAVAILABLE");
    }
    expect(model.getState().brief.decisions).toEqual([]);
    expect(model.getState().draft.text).toBe("Keep this draft");
    await model.saveDecision();
    expect(f.get(a, ".amble/project-brief.json").decisions).toHaveLength(1);
    model.setVisible(false, true);
    await model.setDocuments(["docs/guide.md"]);
    expect(f.get(a, ".amble/project-brief.json").documents).toEqual(["docs/guide.md"]);
    model.setVisible(true);
    await model.setScope("worktree");
    expect(model.getState().brief.decisions).toHaveLength(1);
    expect(model.getState().draft.text).toBe("Keep this draft");
  },
);

test("editing shared decisions retains original origin and records current explicit author/revision", async () => {
  const f = gateway();
  f.put(main, ".amble/repository-brief.json", repositoryDocument());
  const model = openProjectMemory(b);
  model.configure({
    active: true,
    client: f.client,
    conversationId: "author-b",
    provider: "codex",
  });
  await model.load();
  await model.setScope("repository");
  const originalRevision = model.getState().repositoryRevision;
  model.edit(model.getState().brief.decisions[0]!.id);
  model.setDraft({ text: "Use revisions too." });
  await model.saveDecision();
  const saved = f.get(main, ".amble/repository-brief.json").entries[0];
  expect(saved.decision.origin).toEqual(decision().origin);
  expect(saved.provenance).toMatchObject({
    authorAgent: "author-b",
    sourceWorktree: "linked-b",
    basedOnRevision: originalRevision,
  });
  model.select(model.getState().brief.decisions[0]!.id);
  const use = vi.fn(async () => {});
  await model.useSelected(use);
  expect(use).toHaveBeenCalledWith({
    text: expect.stringContaining(
      "Repository decision from worktree linked-b; author agent author-b",
    ),
    files: [],
  });
});

test.each(["shared", "local", "scope", "link", "revoked"])(
  "recall refuses %s changes after selection and retains unsent drafts",
  async (changed) => {
    const f = gateway();
    f.put(main, ".amble/repository-brief.json", repositoryDocument());
    const model = openProjectMemory(a);
    model.configure({ active: true, client: f.client });
    await model.load();
    await model.setScope("repository");
    model.select(model.getState().brief.decisions[0]!.id);
    model.setDraft({ title: "Draft", text: "Keep me" });
    if (changed === "shared") f.put(main, ".amble/repository-brief.json", repositoryDocument());
    if (changed === "local") f.put(a, ".amble/project-brief.json", emptyBrief());
    if (changed === "scope")
      f.put(a, ".amble/memory-scope.json", {
        owner: "amble-memory-scope",
        version: 1,
        scope: "off",
      });
    if (changed === "link") f.links.set(a, other);
    if (changed === "revoked") f.denied.add(main);
    const use = vi.fn(async () => {});
    await model.useSelected(use);
    expect(use).not.toHaveBeenCalled();
    expect(model.getState().draft.text).toBe("Keep me");
  },
);

test.each(["unowned", "malformed", "oversized", "question", "revisionless"])(
  "repository storage rejects %s content without replacing it",
  async (variant) => {
    const f = gateway();
    let content = JSON.stringify(repositoryDocument());
    if (variant === "unowned") content = '{"owner":"another-app"}';
    if (variant === "malformed") content = "{";
    if (variant === "oversized") content = " ".repeat(128 * 1024 + 1);
    if (variant === "question")
      content = JSON.stringify(
        repositoryDocument([
          { ...entry("question"), decision: { ...decision(), kind: "question" } },
        ]),
      );
    f.put(main, ".amble/repository-brief.json", content, true);
    if (variant === "revisionless")
      f.files.get(`${main}/.amble/repository-brief.json`)!.revision = "";
    const repository = f.repository();
    await expect(repository.setScope!("repository", await repository.load())).rejects.toThrow();
    expect(f.files.get(`${main}/.amble/repository-brief.json`)!.text).toBe(content);
    expect(f.writeFile).not.toHaveBeenCalled();
  },
);

test("duplicate explicit additions never overwrite existing repository decisions", async () => {
  const f = gateway();
  f.put(main, ".amble/repository-brief.json", repositoryDocument());
  const repository = f.repository();
  const read = await repository.setScope!("repository", await repository.load());
  await expect(
    repository.save(
      { ...read.brief, decisions: [...read.brief.decisions, decision("duplicate")] },
      read,
    ),
  ).rejects.toThrow("PROJECT_BRIEF_DUPLICATE_DECISION");
  expect(f.get(main, ".amble/repository-brief.json")).toEqual(repositoryDocument());
});

test("scope changes detach missing edit identities while preserving draft text", async () => {
  const f = gateway();
  f.put(main, ".amble/repository-brief.json", repositoryDocument());
  const model = openProjectMemory(a);
  model.configure({ active: true, client: f.client });
  await model.load();
  await model.setScope("repository");
  model.edit(model.getState().brief.decisions[0]!.id);
  model.setDraft({ text: "Retain this edit" });
  await model.setScope("worktree");
  expect(model.getState().draft).toMatchObject({ id: null, text: "Retain this edit" });
});

test("authority loss clears repository data and cancels pending scope responses", async () => {
  const f = gateway();
  f.put(main, ".amble/repository-brief.json", repositoryDocument());
  const model = openProjectMemory(a);
  model.configure({ active: true, client: f.client });
  await model.load();
  await model.setScope("repository");
  model.setDraft({ title: "Retain", text: "Unsent draft" });
  let resolve!: (value: Awaited<ReturnType<typeof f.writeFile>>) => void;
  f.writeFile.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const pending = model.setScope("off");
  await vi.waitFor(() => expect(resolve).toBeTypeOf("function"));
  model.configure({ active: false, client: null });
  resolve({ status: "written" });
  await pending;
  expect(model.getState().brief.decisions).toEqual([]);
  expect(model.getState().sources).toEqual({});
  expect(model.getState().repositoryRevision).toBeNull();
  expect(model.getState().draft.text).toBe("Unsent draft");
});
