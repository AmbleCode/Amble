import { expect, test, vi } from "vitest";
import { addDot, addSpace, addBotsProject, assignProjectBot, editBotsProject } from "./actions";
import { emptyDotsData, readDotsData } from "./model";
import { createDotsRepository, DOTS_INVALID_COPY_KEY, DOTS_STORAGE_KEY } from "./repository";

function memory() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: vi.fn(async (key: string, value: string) => {
      values.set(key, value);
    }),
    removeItem: async (key: string) => {
      values.delete(key);
    },
  };
}

test("Bots project assignments persist with the existing repository without granting Space access", async () => {
  const storage = memory();
  const repo = createDotsRepository(storage);
  await repo.load();
  expect(
    repo.change((data) =>
      editBotsProject(
        assignProjectBot(
          addBotsProject(addDot(addSpace(data, "space"), "dot"), "project"),
          "project",
          "dot",
          true,
        ),
        "project",
        { name: "Launch", spaceId: "space" },
      ),
    ),
  ).toBe(true);
  await repo.flush();
  const restored = createDotsRepository(storage);
  await restored.load();
  expect(restored.getSnapshot().data.projects).toEqual([
    { id: "project", name: "Launch", spaceId: "space", dotIds: ["dot"] },
  ]);
  expect(restored.getSnapshot().data.dots[0]).toMatchObject({ spaceId: null });
  expect(restored.getSnapshot().data.dots[0].authorizedSpaceIds).toBeUndefined();
});
test("loads before accepting edits and restores edits, selected work and tasks", async () => {
  const storage = memory();
  const repo = createDotsRepository(storage);
  expect(repo.change((data) => addSpace(data, "too-early"))).toBe(false);
  await repo.load();
  repo.change((data) => addDot(addSpace(data, "s"), "d"));
  repo.change((data) => ({ ...data, tasks: { d: "Unsent task" } }));
  await repo.flush();
  const restarted = createDotsRepository(storage);
  await restarted.load();
  expect(restarted.getSnapshot().data).toMatchObject({
    selectedDotId: "d",
    selectedSpaceId: "s",
    tasks: { d: "Unsent task" },
  });
  expect(restarted.getSnapshot().status).toBe("saved");
});
test("strict legacy store loads without uploading, rewriting, granting new capabilities or dropping drafts", async () => {
  const storage = memory();
  const legacy = {
    ...addDot(addSpace(emptyDotsData(), "space"), "dot"),
    tasks: { dot: "Existing unsent task" },
    dots: [{ id: "dot", name: "Writer", instructions: "Keep", spaceId: "space" }],
  };
  const raw = JSON.stringify(legacy);
  storage.values.set(DOTS_STORAGE_KEY, raw);
  const repo = createDotsRepository(storage);
  await repo.load();
  expect(repo.getSnapshot()).toMatchObject({ ready: true, status: "saved", data: legacy });
  expect(storage.setItem).not.toHaveBeenCalled();
  expect(storage.values.get(DOTS_STORAGE_KEY)).toBe(raw);
  expect(repo.getSnapshot().data.spaces[0].hostBinding).toBeUndefined();
});
test("failed writes keep the newest edits, and retry persists them", async () => {
  const storage = memory();
  const repo = createDotsRepository(storage);
  await repo.load();
  storage.setItem.mockRejectedValueOnce(new Error("private disk detail"));
  repo.change((data) => addSpace(data, "s"));
  await repo.flush();
  expect(repo.getSnapshot()).toMatchObject({ status: "error", code: "DOTS_STORAGE_WRITE_FAILED" });
  repo.change((data) => ({ ...data, spaces: [{ ...data.spaces[0], name: "Newest draft" }] }));
  await repo.flush();
  expect(JSON.parse(storage.values.get(DOTS_STORAGE_KEY)!).spaces[0].name).toBe("Newest draft");
});
test("serializes slow writes and saves edits typed while a write is pending", async () => {
  const storage = memory();
  let release!: () => void;
  storage.setItem.mockImplementationOnce(async (key, value) => {
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    storage.values.set(key, value);
  });
  const repo = createDotsRepository(storage);
  await repo.load();
  repo.change((data) => addSpace(data, "s"));
  await vi.waitFor(() => expect(release).toBeDefined());
  repo.change((data) => ({ ...data, query: "typed during save" }));
  release();
  await repo.flush();
  expect(JSON.parse(storage.values.get(DOTS_STORAGE_KEY)!).query).toBe("typed during save");
});
test("saves an edit made as a write finishes but before the storage lock is released", async () => {
  const storage = memory();
  let releaseLock!: () => void;
  // Like the browser's lock manager: the lock is released a little after the write itself ends.
  const lock = async (run: () => Promise<void>) => {
    await run();
    await new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
  };
  const repo = createDotsRepository(storage, lock);
  await repo.load();
  repo.change((data) => addSpace(data, "s"));
  await vi.waitFor(() => expect(repo.getSnapshot().status).toBe("saved"));
  repo.change((data) => ({ ...data, query: "linked as the write finished" }));
  releaseLock();
  await vi.waitFor(() =>
    expect(JSON.parse(storage.values.get(DOTS_STORAGE_KEY)!).query).toBe(
      "linked as the write finished",
    ),
  );
  releaseLock();
  await vi.waitFor(() => expect(repo.getSnapshot().status).toBe("saved"));
});
test("unreadable saved data is kept aside and replaced, never shown as an error", async () => {
  const storage = memory();
  storage.values.set(DOTS_STORAGE_KEY, "broken user data");
  const repo = createDotsRepository(storage);
  await repo.load();
  expect(repo.getSnapshot()).toMatchObject({ ready: true, code: null });
  expect(repo.getSnapshot().data.dots).toEqual([]);
  // The first copy that failed is never lost, and later repairs do not overwrite it.
  expect(storage.values.get(DOTS_INVALID_COPY_KEY)).toBe("broken user data");
  await repo.flush();
  expect(JSON.parse(storage.values.get(DOTS_STORAGE_KEY)!).version).toBe(1);
  storage.values.set(DOTS_STORAGE_KEY, "broken again");
  await createDotsRepository(storage).load();
  expect(storage.values.get(DOTS_INVALID_COPY_KEY)).toBe("broken user data");
});
test("a copy with a dangling reference is mended and keeps everything valid", async () => {
  const storage = memory();
  const data = addSpace(emptyDotsData(), "space-a");
  const withBot = {
    ...data,
    dots: [{ id: "bot-a", name: "A", instructions: "a", spaceId: "space-a" }],
    projects: [
      { id: "project-1", name: "P", spaceId: "space-gone", dotIds: ["bot-a", "bot-gone"] },
    ],
  };
  storage.values.set(DOTS_STORAGE_KEY, JSON.stringify(withBot));
  const repo = createDotsRepository(storage);
  await repo.load();
  const loaded = repo.getSnapshot();
  expect(loaded).toMatchObject({ ready: true, code: null });
  expect(loaded.data.dots.map((dot) => dot.id)).toEqual(["bot-a"]);
  expect(loaded.data.projects).toEqual([
    { id: "project-1", name: "P", spaceId: null, dotIds: ["bot-a"] },
  ]);
  expect(storage.values.get(DOTS_INVALID_COPY_KEY)).toBe(JSON.stringify(withBot));
  await repo.flush();
  expect(readDotsData(JSON.parse(storage.values.get(DOTS_STORAGE_KEY)!)).projects).toHaveLength(1);
});
test("another window's changes stop stale writes and preserve the local draft", async () => {
  const storage = memory();
  const first = createDotsRepository(storage);
  const second = createDotsRepository(storage);
  await Promise.all([first.load(), second.load()]);
  first.change((data) => addSpace(data, "first"));
  await first.flush();
  const stored = storage.values.get(DOTS_STORAGE_KEY);
  second.change((data) => addSpace(data, "second"));
  await second.flush();
  expect(second.getSnapshot()).toMatchObject({ status: "conflict", code: "DOTS_STORAGE_CONFLICT" });
  expect(second.getSnapshot().data.spaces[0].id).toBe("second");
  expect(storage.values.get(DOTS_STORAGE_KEY)).toBe(stored);
  await second.reloadSaved();
  expect(second.getSnapshot()).toMatchObject({ ready: true, status: "saved" });
  expect(second.getSnapshot().data.spaces[0].id).toBe("first");
  second.change((data) => ({ ...data, query: "Recovered editing" }));
  await second.flush();
  expect(JSON.parse(storage.values.get(DOTS_STORAGE_KEY)!).query).toBe("Recovered editing");
});
