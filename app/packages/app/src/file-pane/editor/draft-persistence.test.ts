import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  flushFileDraftPersistence,
  createFileDraftStorage,
  connectFileDraftPersistence,
  fileDraftKey,
} from "./draft-persistence";
import { FileEditorModel, type FileEditorFile } from "./model";

const file: FileEditorFile = {
  content: "initial",
  hasBom: false,
  version: {
    status: "ready",
    cwd: "/project",
    path: "main.js",
    size: 7,
    modifiedAt: "2026-09-09T00:00:00Z",
    revision: "initial",
  },
};
const key = fileDraftKey("host-a", "/project", "main.js");
const values = new Map<string, string>();
const models: FileEditorModel[] = [];
const cleanups: Array<() => void> = [];
const write = vi.fn();
const onStorageError = vi.fn();
function setup(current = file) {
  const model = new FileEditorModel({ file: current, session: { write } });
  models.push(model);
  return model;
}
function backing() {
  return {
    getItem: vi.fn(async (name: string) => values.get(name) ?? null),
    setItem: vi.fn(async (name: string, raw: string) => {
      values.set(name, raw);
    }),
    removeItem: vi.fn(async (name: string) => {
      values.delete(name);
    }),
  };
}
function connect(model: FileEditorModel, storage: ReturnType<typeof createFileDraftStorage>) {
  const connection = connectFileDraftPersistence({ model, storage, key, onStorageError });
  cleanups.push(connection.close);
  return connection;
}
beforeEach(() => {
  vi.useFakeTimers();
  values.clear();
  write.mockReset().mockRejectedValue(new Error("disconnected"));
  onStorageError.mockReset();
});
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  for (const model of models.splice(0)) model.dispose();
  vi.useRealTimers();
});

test("global checkpoint waits for closed-pane hydration and saves newer typing", async () => {
  const disk = backing();
  let resolveRead!: (raw: string | null) => void;
  disk.getItem.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveRead = resolve;
      }),
  );
  const model = setup();
  const connection = connect(model, createFileDraftStorage(disk));
  model.edit("latest before hydration");
  connection.close();
  let saved = false;
  const drained = flushFileDraftPersistence().then(() => {
    saved = true;
    return undefined;
  });
  await Promise.resolve();
  expect(saved).toBe(false);
  resolveRead(JSON.stringify({ content: "old recovery", base: file }));
  await drained;
  expect(JSON.parse(values.get(key)!)).toMatchObject({ content: "latest before hydration" });
});

test("recovers an offline draft after a new model and storage instance are created", async () => {
  const first = setup();
  const storage = createFileDraftStorage(backing());
  const connection = connect(first, storage);
  await connection.ready;
  first.edit("offline draft");
  await vi.advanceTimersByTimeAsync(800);
  expect(first.getSnapshot().status).toBe("error");
  connection.close();
  first.dispose();
  const reopened = setup();
  await connect(reopened, createFileDraftStorage(backing())).ready;
  expect(reopened.getSnapshot().content).toBe("offline draft");
  write.mockResolvedValue({
    status: "written",
    size: 13,
    modifiedAt: file.version.modifiedAt,
    revision: "saved",
  });
  await vi.advanceTimersByTimeAsync(800);
  expect(write).toHaveBeenLastCalledWith({
    content: "offline draft",
    expectedModifiedAt: file.version.modifiedAt,
    expectedRevision: "initial",
  });
  expect(reopened.getSnapshot().status).toBe("clean");
  expect(values.has(key)).toBe(false);
});

test("a changed host file restores the draft as a conflict without writing", async () => {
  values.set(key, JSON.stringify({ content: "phone draft", base: file }));
  const model = setup({
    ...file,
    content: "host edit",
    version: { ...file.version, revision: "host" },
  });
  await connect(model, createFileDraftStorage(backing())).ready;
  expect(model.getSnapshot()).toMatchObject({
    status: "conflict",
    content: "phone draft",
    observedVersion: { revision: "host" },
  });
  await vi.advanceTimersByTimeAsync(5000);
  expect(write).not.toHaveBeenCalled();
  await model.reload();
  await vi.advanceTimersByTimeAsync(0);
  expect(model.getSnapshot().content).toBe("host edit");
  expect(values.has(key)).toBe(false);
});

test("late hydration never replaces typing made while storage was loading", async () => {
  let finish: (value: string) => void = () => {};
  const disk = backing();
  disk.getItem.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const model = setup();
  const connection = connect(model, createFileDraftStorage(disk));
  await vi.advanceTimersByTimeAsync(0);
  model.edit("new input");
  finish(JSON.stringify({ content: "old draft", base: file }));
  await connection.ready;
  expect(model.getSnapshot().content).toBe("new input");
  expect(JSON.parse(values.get(key)!)).toMatchObject({ content: "new input" });
});

test("draft identities distinguish hosts, roots and paths containing separators", () => {
  expect(
    new Set([
      fileDraftKey("a", "b:c", "d"),
      fileDraftKey("a:b", "c", "d"),
      fileDraftKey("a", "b", "c:d"),
      fileDraftKey("other", "b:c", "d"),
    ]).size,
  ).toBe(4);
});

test("storage quota failure reports failure and leaves the unsaved model intact", async () => {
  const disk = backing();
  disk.setItem.mockRejectedValue(new Error("quota"));
  const model = setup();
  await connect(model, createFileDraftStorage(disk)).ready;
  model.edit("unsaved");
  await vi.advanceTimersByTimeAsync(0);
  expect(onStorageError).toHaveBeenLastCalledWith(true);
  expect(model.getSnapshot()).toMatchObject({
    content: "unsaved",
    modified: true,
    status: "dirty",
  });
});

test("a failed host observation during hydration retains the existing recovery record", async () => {
  const raw = JSON.stringify({ content: "phone draft", base: file });
  values.set(key, raw);
  const model = setup();
  model.receiveFileObservation({
    status: "error",
    cwd: file.version.cwd,
    path: file.version.path,
    error: "offline",
  });
  await connect(model, createFileDraftStorage(backing())).ready;
  expect(values.get(key)).toBe(raw);
  expect(write).not.toHaveBeenCalled();
  model.receiveFileObservation({ status: "ready", file });
  await vi.advanceTimersByTimeAsync(0);
  expect(model.getSnapshot().content).toBe("phone draft");
  expect(JSON.parse(values.get(key)!)).toMatchObject({ content: "phone draft" });
});

test("closing a view queues its latest draft before the next view reads storage", async () => {
  const disk = backing();
  const storage = createFileDraftStorage(disk);
  let finishWrite: () => void = () => {};
  disk.setItem.mockImplementationOnce(async (name, raw) => {
    await new Promise<void>((resolve) => {
      finishWrite = resolve;
    });
    values.set(name, raw);
  });
  const first = setup();
  const connection = connect(first, storage);
  await connection.ready;
  first.edit("first edit");
  await vi.advanceTimersByTimeAsync(0);
  first.edit("latest edit");
  connection.close();
  first.dispose();
  const second = setup();
  const restored = connect(second, storage);
  finishWrite();
  await restored.ready;
  expect(second.getSnapshot().content).toBe("latest edit");
});

test("a draft for a different project cannot replace or save this document", async () => {
  const raw = JSON.stringify({
    content: "wrong project",
    base: { ...file, version: { ...file.version, cwd: "/other" } },
  });
  values.set(key, raw);
  const model = setup();
  await connect(model, createFileDraftStorage(backing())).ready;
  expect(model.getSnapshot().content).toBe("initial");
  await vi.advanceTimersByTimeAsync(800);
  expect(write).not.toHaveBeenCalled();
  expect(values.get(key)).toBe(raw);
});

test("a checkpoint rejects failed writes and retains the model draft", async () => {
  const disk = backing();
  disk.setItem.mockRejectedValue(new Error("quota"));
  const model = setup();
  const connection = connect(model, createFileDraftStorage(disk));
  await connection.ready;
  model.edit("must survive");
  await expect(connection.flush()).rejects.toThrow("FILE_DRAFT_STORAGE_FAILED");
  expect(model.getSnapshot().content).toBe("must survive");
  disk.setItem.mockImplementation(async (name, raw) => {
    values.set(name, raw);
  });
  await connection.flush();
  expect(JSON.parse(values.get(key)!)).toMatchObject({ content: "must survive" });
});
test("a checkpoint rejects failed hydration instead of claiming saved", async () => {
  const disk = backing();
  disk.getItem.mockRejectedValue(new Error("read denied"));
  const connection = connect(setup(), createFileDraftStorage(disk));
  await expect(connection.flush()).rejects.toThrow("FILE_DRAFT_STORAGE_FAILED");
});
