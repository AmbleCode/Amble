import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStudioAsyncStorage } from "./index";
// Integration tests intentionally exercise existing owner internals without
// exporting new production entry points or substituting a DTO/model clone.
import { createDraftPersistStorage } from "../../../../stores/draft-store/persistence";
import { PersistedDraftStoreSchema } from "../../../../stores/draft-store/migration";
import { createValidatedPersistStorage } from "../../../../storage/validated-persist-storage";
import {
  createFileDraftStorage,
  connectFileDraftPersistence,
  fileDraftKey,
} from "../../../../file-pane/editor/draft-persistence";
import { FileEditorModel, type FileEditorFile } from "../../../../file-pane/editor/model";

const models: FileEditorModel[] = [];
const cleanups: (() => void)[] = [];
const file: FileEditorFile = {
  content: "initial",
  hasBom: false,
  version: {
    status: "ready",
    cwd: "/project",
    path: "main.ts",
    size: 7,
    modifiedAt: "2026-10-06T00:00:00Z",
    revision: "initial",
  },
};
function stateApi() {
  let state: unknown;
  return {
    getState: () => state,
    setState: (next: unknown) => {
      state = structuredClone(next);
    },
  };
}
function model(current = file) {
  const result = new FileEditorModel({
    file: current,
    session: { write: vi.fn().mockRejectedValue(new Error("offline")) },
  });
  models.push(result);
  return result;
}
function connect(
  current: FileEditorModel,
  backing: ReturnType<typeof createStudioAsyncStorage>,
  key = fileDraftKey("host-a", "/project", "main.ts"),
) {
  const port = connectFileDraftPersistence({
    model: current,
    storage: createFileDraftStorage(backing),
    key,
    onStorageError: vi.fn(),
  });
  cleanups.push(port.close);
  return port;
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  models.splice(0).forEach((value) => value.dispose());
  vi.useRealTimers();
});

describe("existing foundation owners on VS Code storage", () => {
  it("flushes and reloads the actual composer checkpoint owner/schema without changing draft lifecycle", async () => {
    const api = stateApi();
    const backing = createStudioAsyncStorage({ api });
    const checkpoint = createDraftPersistStorage(
      createValidatedPersistStorage(backing, PersistedDraftStoreSchema),
    );
    const state = {
      drafts: {
        agent: {
          input: { text: "unsent draft", attachments: [] },
          lifecycle: "active" as const,
          updatedAt: 1,
          version: 1,
        },
      },
      createModalDraft: null,
    };
    await checkpoint.setItem("paseo-drafts", { state, version: 5 });
    const next = {
      ...state,
      drafts: {
        agent: {
          ...state.drafts.agent,
          input: { text: "latest typing", attachments: [] },
          version: 2,
        },
      },
    };
    checkpoint.setItem("paseo-drafts", { state: next, version: 5 });
    await checkpoint.flushForHandoff();
    const reload = createDraftPersistStorage(
      createValidatedPersistStorage(createStudioAsyncStorage({ api }), PersistedDraftStoreSchema),
    );
    expect(await reload.getItem("paseo-drafts")).toEqual({ state: next, version: 5 });
    await reload.removeItem("paseo-drafts");
    expect(await reload.getItem("paseo-drafts")).toBeNull();
  });
  it("restores real editor unsaved bytes after reload while retaining host revision binding", async () => {
    const api = stateApi();
    const first = model();
    const port = connect(first, createStudioAsyncStorage({ api }));
    await port.ready;
    first.edit("unsaved Studio edit");
    await vi.advanceTimersByTimeAsync(0);
    port.close();
    first.dispose();
    const second = model();
    await connect(second, createStudioAsyncStorage({ api })).ready;
    expect(second.getSnapshot()).toMatchObject({
      content: "unsaved Studio edit",
      modified: true,
      version: file.version,
    });
  });
  it("uses the existing conflict flow when restored draft base differs from current authorized host file", async () => {
    const api = stateApi();
    const backing = createStudioAsyncStorage({ api });
    await backing.setItem(
      fileDraftKey("host-a", "/project", "main.ts"),
      JSON.stringify({ content: "local unsaved", base: file }),
    );
    const current = model({
      ...file,
      content: "changed on host",
      version: { ...file.version, status: "ready", revision: "new-host-revision" },
    });
    await connect(current, createStudioAsyncStorage({ api })).ready;
    expect(current.getSnapshot()).toMatchObject({
      content: "local unsaved",
      status: "conflict",
      modified: true,
    });
  });
  it("does not restore a different host/project draft into this editor", async () => {
    const api = stateApi();
    const backing = createStudioAsyncStorage({ api });
    await backing.setItem(
      fileDraftKey("host-b", "/other", "main.ts"),
      JSON.stringify({
        content: "other project",
        base: { ...file, version: { ...file.version, status: "ready", cwd: "/other" } },
      }),
    );
    const current = model();
    await connect(current, createStudioAsyncStorage({ api })).ready;
    expect(current.getSnapshot().content).toBe("initial");
  });
  it("does not let deferred hydration replace typing made in the new editor", async () => {
    const api = stateApi();
    const backing = createStudioAsyncStorage({ api });
    await backing.setItem(
      fileDraftKey("host-a", "/project", "main.ts"),
      JSON.stringify({ content: "older restored draft", base: file }),
    );
    const current = model();
    const port = connect(current, createStudioAsyncStorage({ api }));
    current.edit("newer typing");
    await port.ready;
    await vi.advanceTimersByTimeAsync(0);
    expect(current.getSnapshot().content).toBe("newer typing");
    expect(
      JSON.parse((await backing.getItem(fileDraftKey("host-a", "/project", "main.ts")))!).content,
    ).toBe("newer typing");
  });
  it("retains drafts through an unavailable authorized file read without claiming a host save", async () => {
    const api = stateApi();
    const backing = createStudioAsyncStorage({ api });
    const key = fileDraftKey("host-a", "/project", "main.ts");
    const raw = JSON.stringify({ content: "local recovery", base: file });
    await backing.setItem(key, raw);
    const current = model();
    current.receiveFileObservation({
      status: "error",
      cwd: "/project",
      path: "main.ts",
      error: "offline",
    });
    await connect(current, createStudioAsyncStorage({ api })).ready;
    expect(await backing.getItem(key)).toBe(raw);
    current.receiveFileObservation({ status: "ready", file });
    await vi.advanceTimersByTimeAsync(0);
    expect(current.getSnapshot().content).toBe("local recovery");
  });
});
