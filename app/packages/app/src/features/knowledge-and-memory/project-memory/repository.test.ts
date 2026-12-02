import { expect, test, vi } from "vitest";
import { emptyBrief } from "./brief";
import { openProjectMemory } from "./model";
import { projectBriefRepository, type ProjectMemoryClient } from "./repository";

function gateway() {
  let content: string | null = null;
  let revision = 0;
  const modifiedAt = "2026-10-08T09:00:00.000Z";
  const replace = (text: string) => {
    content = text;
    revision++;
  };
  const readFile = vi.fn(async () => {
    if (content === null) throw new Error("missing");
    const bytes = new TextEncoder().encode(content);
    return {
      kind: "text",
      size: bytes.length,
      bytes,
      revision: `revision-${revision}`,
      modifiedAt,
    };
  });
  const createFileEntry = vi.fn(async () => {
    if (content !== null) return { success: false };
    replace("");
    return { success: true };
  });
  const writeFile = vi.fn(
    async (input: { content: string; expectedRevision: string; expectedModifiedAt: string }) => {
      if (
        input.expectedRevision !== `revision-${revision}` ||
        input.expectedModifiedAt !== modifiedAt
      )
        return { status: "conflict" };
      replace(input.content);
      return { status: "written", revision: `revision-${revision}`, modifiedAt };
    },
  );
  const client = {
    listDirectory: vi.fn(async (_cwd: string, path: string) => {
      if (path === ".") return { entries: [{ name: ".amble", kind: "directory" }] };
      return { entries: content === null ? [] : [{ name: "project-brief.json", kind: "file" }] };
    }),
    readFile,
    createFileEntry,
    writeFile,
  } as unknown as ProjectMemoryClient;
  return { client, readFile, createFileEntry, writeFile, replace, getContent: () => content };
}

for (const concurrent of [
  JSON.stringify(emptyBrief()),
  JSON.stringify({ ...emptyBrief(), recall: false, documents: ["docs/retain.md"] }),
]) {
  test(`first creation refuses intervening nonempty content (${concurrent.length} bytes) without writing`, async () => {
    const f = gateway();
    const repository = projectBriefRepository(f.client, "project");
    const expected = await repository.load();
    const create = f.createFileEntry.getMockImplementation()!;
    f.createFileEntry.mockImplementationOnce(async () => {
      const result = await create();
      f.replace(concurrent);
      return result;
    });
    await expect(repository.save({ ...emptyBrief(), recall: true }, expected)).rejects.toThrow(
      "PROJECT_BRIEF_CONFLICT",
    );
    expect(f.writeFile).not.toHaveBeenCalled();
    expect(f.getContent()).toBe(concurrent);
  });
}

test("a write after the accepted empty read is refused by the actual read revision guard", async () => {
  const f = gateway();
  const repository = projectBriefRepository(f.client, "project");
  const expected = await repository.load();
  const read = f.readFile.getMockImplementation()!;
  const concurrent = JSON.stringify({ ...emptyBrief(), documents: ["docs/retain.md"] });
  f.readFile.mockImplementationOnce(async () => {
    const snapshot = await read();
    f.replace(concurrent);
    return snapshot;
  });
  await expect(repository.save(emptyBrief(), expected)).rejects.toThrow("PROJECT_BRIEF_CONFLICT");
  expect(f.writeFile).toHaveBeenCalledWith(
    expect.objectContaining({
      expectedRevision: "revision-1",
      expectedModifiedAt: "2026-10-08T09:00:00.000Z",
    }),
  );
  expect(f.getContent()).toBe(concurrent);
});

test("ordinary first save, interrupted empty-file recovery and existing brief edits remain revision guarded", async () => {
  const f = gateway();
  const repository = projectBriefRepository(f.client, "project");
  const first = await repository.save({ ...emptyBrief(), recall: false }, await repository.load());
  expect(first.brief.recall).toBe(false);
  await repository.save({ ...first.brief, recall: true }, first);
  expect(f.createFileEntry).toHaveBeenCalledOnce();
  f.replace("");
  const interrupted = await repository.load();
  await repository.save({ ...interrupted.brief, documents: ["docs/recover.md"] }, interrupted);
  expect(f.createFileEntry).toHaveBeenCalledOnce();
  expect(JSON.parse(f.getContent()!).documents).toEqual(["docs/recover.md"]);
});

test("first creation requires zero advertised size, zero actual bytes and actual revision/time", async () => {
  const cases: Partial<Awaited<ReturnType<ReturnType<typeof gateway>["readFile"]>>>[] = [
    { size: 1 },
    { bytes: new Uint8Array([32]) },
    { revision: "" },
    { modifiedAt: "invalid" },
  ];
  for (const patch of cases) {
    const f = gateway();
    const repository = projectBriefRepository(f.client, "project");
    const expected = await repository.load();
    const read = f.readFile.getMockImplementation()!;
    f.readFile.mockImplementationOnce(async () => ({ ...(await read()), ...patch }));
    await expect(repository.save(emptyBrief(), expected)).rejects.toThrow();
    expect(f.writeFile).not.toHaveBeenCalled();
  }
});

test("creation race conflict retains the submitted decision editor and other actor's source selection", async () => {
  const f = gateway();
  const repository = projectBriefRepository(f.client, "project");
  const model = openProjectMemory("project", repository);
  model.configure({ active: true, client: null });
  await model.load();
  model.setDraft({ title: "Unfinished decision", text: "Preserve this exact draft." });
  const create = f.createFileEntry.getMockImplementation()!;
  const concurrent = JSON.stringify({ ...emptyBrief(), documents: ["docs/retain.md"] });
  f.createFileEntry.mockImplementationOnce(async () => {
    const result = await create();
    f.replace(concurrent);
    return result;
  });
  await model.saveDecision();
  expect(model.getState().error).toBe("PROJECT_BRIEF_CONFLICT");
  expect(model.getState().draft.text).toBe("Preserve this exact draft.");
  expect(f.getContent()).toBe(concurrent);
  expect(f.writeFile).not.toHaveBeenCalled();
});
