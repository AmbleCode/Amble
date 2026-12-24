import { Buffer } from "buffer";
import { describe, expect, it, vi } from "vitest";
import { openRecording, type RecordingClient, type RecordingDraft } from "./model";
import { checkDestination, checkSource, parseRecordingStatus, recordingPaths } from "./contracts";

const id = "a".repeat(32);
function fixture(draft?: RecordingDraft) {
  let current = true;
  const client = {
    createTerminal: vi.fn(async () => ({ terminal: { id: "recorder" }, error: null })),
    killTerminal: vi.fn(async () => ({ success: true })),
    sendTerminalInput: vi.fn<RecordingClient["sendTerminalInput"]>(),
    listTerminals: vi.fn(async () => ({ terminals: [] })),
    readFile: vi.fn(async (_cwd: string, path: string) => ({
      bytes: Buffer.from(
        path.endsWith("status.json")
          ? JSON.stringify({ version: 1, id, phase: "finished", exitCode: 0 })
          : "import { test } from '@playwright/test';\ntest('flow', async () => {});\n",
      ),
    })),
    importFile: vi.fn(async () => ({ status: "imported", revision: "saved", error: null })),
  };
  const retained = vi.fn(),
    run = vi.fn(async () => ({ runId: "test-run" })),
    terminalCreated = vi.fn();
  const model = openRecording({
    client: client as unknown as RecordingClient,
    cwd: "/approved",
    workspaceId: "workspace",
    url: "http://localhost:3000",
    createId: () => id,
    current: () => current,
    retain: retained,
    run,
    terminalCreated,
    draft,
  });
  return {
    model,
    client,
    run,
    retained,
    terminalCreated,
    retire: () => {
      current = false;
    },
  };
}
describe("explicit recorded checks", () => {
  it("opens inertly, launches only explicitly, reviews exact generated source and saves exclusively before any run", async () => {
    const f = fixture();
    expect(f.client.createTerminal).not.toHaveBeenCalled();
    await f.model.start();
    expect(f.client.createTerminal).toHaveBeenCalledWith(
      "/approved",
      "Record app flow",
      undefined,
      expect.objectContaining({
        command: "node",
        workspaceId: "workspace",
        args: expect.arrayContaining([id, "http://localhost:3000"]),
      }),
    );
    expect(f.model.getSnapshot().source).toBe("");
    await f.model.review();
    f.model.setSource("// reviewed\n");
    f.model.setPath("e2e/account-flow.spec.ts");
    await f.model.save();
    expect(f.client.importFile).toHaveBeenCalledWith({
      cwd: "/approved",
      path: "e2e/account-flow.spec.ts",
      contentBase64: Buffer.from("// reviewed\n").toString("base64"),
      expectedRevision: null,
    });
    expect(f.run).not.toHaveBeenCalled();
    await f.model.run();
    expect(f.run).toHaveBeenCalledWith(
      "e2e/account-flow.spec.ts",
      expect.stringMatching(/^[a-f0-9]{64}$/),
      expect.any(Function),
    );
  });
  it("retains source on save conflicts and never runs an unsaved/edited check", async () => {
    const f = fixture();
    await f.model.start();
    await f.model.review();
    f.client.importFile.mockResolvedValue({ status: "exists", revision: "existing", error: null });
    await f.model.save();
    await f.model.run();
    expect(f.model.getSnapshot().source).toContain("test('flow'");
    expect(f.model.getSnapshot().error).toContain("SAVE_FAILED");
    expect(f.run).not.toHaveBeenCalled();
    f.client.importFile.mockResolvedValue({ status: "imported", revision: "saved", error: null });
    await f.model.save();
    f.model.setSource("// edited after save");
    await f.model.run();
    expect(f.run).not.toHaveBeenCalled();
  });
  it("keeps a completed recorder terminal compatible with final status, and labels interrupted partial source", async () => {
    const f = fixture();
    await f.model.start();
    f.client.listTerminals.mockResolvedValue({ terminals: [{ id: "recorder" }] as never[] });
    await f.model.review();
    expect(f.model.getSnapshot().phase).toBe("review");
    const interrupted = fixture();
    await interrupted.model.start();
    interrupted.client.readFile.mockImplementation(async (_cwd, path) => {
      if (path.endsWith("status.json")) throw new Error("missing");
      return { bytes: Buffer.from("// partial") };
    });
    await interrupted.model.review();
    expect(interrupted.model.getSnapshot().feedback).toContain("not confirmed");
  });
  it("kills a recorder returned after unmount instead of publishing to another project", async () => {
    const f = fixture();
    let resolve!: (v: Awaited<ReturnType<typeof f.client.createTerminal>>) => void;
    f.client.createTerminal.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const pending = f.model.start();
    f.model.dispose();
    resolve({ terminal: { id: "late" }, error: null });
    await pending;
    expect(f.client.killTerminal).toHaveBeenCalledWith("late");
    expect(f.terminalCreated).not.toHaveBeenCalled();
  });
  it("fences a late source read and retains reviewed edits through close/reopen", async () => {
    const f = fixture();
    await f.model.start();
    await f.model.review();
    f.model.setSource("// unsent work");
    f.model.close();
    const draft = f.retained.mock.calls.at(-1)![0] as RecordingDraft;
    f.model.dispose();
    const restored = fixture(draft);
    expect(restored.model.getSnapshot().source).toBe("// unsent work");
    let resolve!: (v: Awaited<ReturnType<typeof restored.client.readFile>>) => void;
    restored.client.readFile.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const pending = restored.model.review();
    restored.retire();
    resolve({ bytes: Buffer.from("{}") });
    await pending;
    expect(restored.model.getSnapshot().source).toBe("// unsent work");
    expect(restored.client.importFile).not.toHaveBeenCalled();
  });
  it("does not allow starting a second recorder while one launch is pending", async () => {
    const f = fixture();
    let resolve!: (v: Awaited<ReturnType<typeof f.client.createTerminal>>) => void;
    f.client.createTerminal.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const first = f.model.start();
    await f.model.start();
    expect(f.client.createTerminal).toHaveBeenCalledTimes(1);
    resolve({ terminal: { id: "recorder" }, error: null });
    await first;
  });
  it("requests graceful recorder interruption and reserves forced kill for disposal", async () => {
    const f = fixture();
    await f.model.start();
    await f.model.stop();
    expect(f.client.sendTerminalInput).toHaveBeenCalledTimes(1);
    expect(f.client.sendTerminalInput).toHaveBeenCalledWith("recorder", {
      type: "input",
      data: "\u0003",
    });
    expect(f.client.killTerminal).not.toHaveBeenCalled();
    expect(f.model.getSnapshot().feedback).toContain("Stop requested");
    f.model.dispose();
    expect(f.client.killTerminal).toHaveBeenCalledWith("recorder");
  });
  it("ignores an old held forced-kill failure after reactivation and a new recording generation", async () => {
    const f = fixture();
    await f.model.start();
    let reject!: (reason: Error) => void;
    f.client.killTerminal.mockReturnValue(
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
    );
    f.model.dispose();
    f.model.activate();
    f.model.setSource("// retained source");
    await f.model.save();
    f.model.newRecording();
    f.client.createTerminal.mockResolvedValue({ terminal: { id: "new-recorder" }, error: null });
    await f.model.start();
    reject(new Error("old kill failed"));
    await Promise.resolve();
    expect(f.model.getSnapshot()).toMatchObject({
      phase: "recording",
      terminalId: "new-recorder",
      error: null,
    });
  });
  it("clears cancelled save busy state on close while retaining source and rejecting the late acknowledgement", async () => {
    const f = fixture();
    await f.model.start();
    await f.model.review();
    f.model.setSource("// reviewed pending save");
    let finish!: (value: Awaited<ReturnType<typeof f.client.importFile>>) => void;
    f.client.importFile.mockReturnValue(
      new Promise((done) => {
        finish = done;
      }),
    );
    const save = f.model.save();
    expect(f.model.getSnapshot().busy).toBe(true);
    f.model.close();
    f.model.activate();
    expect(f.model.getSnapshot().busy).toBe(false);
    expect(f.model.getSnapshot().source).toBe("// reviewed pending save");
    finish({ status: "imported", revision: "late", error: null });
    await save;
    expect(f.model.getSnapshot().saved).toBeNull();
    expect(f.model.getSnapshot().feedback).toContain("Save acknowledgement was interrupted");
    f.client.importFile.mockResolvedValue({ status: "imported", revision: "fresh", error: null });
    f.model.setPath("e2e/new-name.spec.ts");
    await f.model.save();
    expect(f.model.getSnapshot().saved?.path).toBe("e2e/new-name.spec.ts");
  });
  it("clears cancelled run busy state on close without publishing a late result or discarding the saved source", async () => {
    const f = fixture();
    await f.model.start();
    await f.model.review();
    await f.model.save();
    const saved = f.model.getSnapshot().saved;
    let finish!: (value: { runId: string }) => void;
    f.run.mockReturnValue(
      new Promise((done) => {
        finish = done;
      }),
    );
    const run = f.model.run();
    expect(f.model.getSnapshot().busy).toBe(true);
    f.model.close();
    f.model.activate();
    expect(f.model.getSnapshot().busy).toBe(false);
    expect(f.model.getSnapshot().saved).toEqual(saved);
    finish({ runId: "late" });
    await run;
    expect(f.model.getSnapshot().feedback).toContain("Run acknowledgement was interrupted");
    f.run.mockResolvedValue({ runId: "fresh" });
    await f.model.run();
    expect(f.run).toHaveBeenCalledTimes(2);
  });
});
it("rejects unsafe names, oversized source and malformed/mismatched recorder status", () => {
  for (const path of [
    "../../escape.spec.ts",
    "/root.spec.ts",
    "C:/escape.spec.ts",
    "tests/a;touch.spec.ts",
    "tests/a[0].spec.ts",
    ".amble/test.spec.ts",
    "tests/../x.spec.ts",
    "tests/file.ts",
  ])
    expect(checkDestination(path)).toBeNull();
  expect(checkDestination("e2e/settings-flow.spec.ts")).toBe("e2e/settings-flow.spec.ts");
  expect(checkSource("x".repeat(128 * 1024 + 1))).toBe(false);
  expect(
    parseRecordingStatus(
      JSON.stringify({ version: 1, id: "b".repeat(32), phase: "finished", exitCode: 0 }),
      id,
    ),
  ).toBeNull();
  expect(() => recordingPaths("../../escape")).toThrow("ID_INVALID");
});
