import { afterEach, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import {
  canonicalSongResponsibilityRequest,
  type SongResponsibilitiesResult,
} from "@getpaseo/protocol/song-responsibilities";
import { createResponsibilityModel, ResponsibilityNotAdmittedError } from "./model";
import { responsibilityIntentDigest } from "./draft";
import {
  fixture,
  ready,
  fill,
  record,
  selection,
  source,
  nextWakeAt,
  control,
  snapshotResult,
} from "./test-fixture";

const models: ReturnType<typeof createResponsibilityModel>[] = [];
afterEach(() => {
  for (const model of models.splice(0)) model.setActive(false);
});
function make(records: ReturnType<typeof record>[] = []) {
  const f = fixture(records);
  models.push(f.model);
  return f;
}

it.each([false, true])(
  "a source capability lost before admission retains the draft without an uncertain journal (during confirmation=%s)",
  async (duringConfirmation) => {
    const saved = record({
      sourceRule: {
        mode: "scheduled-source-change",
        comparisonVersion: 1,
        everyMs: 60_000,
        maxUnchangedEveryMs: 240_000,
        maxCheckMs: 60_000,
      },
    });
    const f = make([saved]);
    let supported = true;
    f.ports.sourceRulesSupported = () => supported;
    await ready(f);
    f.model.edit(saved.id);
    await vi.waitFor(() => expect(f.model.getSnapshot().savingDraft).toBe(false));
    f.model.review();
    expect(f.model.getSnapshot().review).toMatchObject({
      action: "edit",
      sourceRule: saved.sourceRule,
    });
    let approve!: (value: boolean) => void;
    const confirm = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          approve = resolve;
        }),
    );
    f.ports.confirm = confirm;
    f.execute.mockClear();
    f.storage.setItem.mockClear();
    if (!duringConfirmation) supported = false;
    const pending = f.model.submitReview();
    if (duringConfirmation) {
      expect(confirm).toHaveBeenCalledOnce();
      supported = false;
      approve(true);
    }
    await pending;
    expect(confirm).toHaveBeenCalledTimes(Number(duringConfirmation));
    expect(f.execute).not.toHaveBeenCalled();
    expect(f.storage.setItem).not.toHaveBeenCalled();
    expect(f.model.getSnapshot()).toMatchObject({
      pending: null,
      review: null,
      form: { sourceRuleMode: "source-change" },
      error: expect.stringContaining("Your draft is retained"),
    });
    for (const raw of f.values.values()) expect(JSON.parse(raw).pending).toBeNull();
  },
);

it("persists immutable canonical request identity and exact model before host dispatch", async () => {
  const f = make();
  await ready(f);
  await fill(f);
  f.execute.mockImplementation(async (input) => {
    const saved = JSON.parse([...f.values.values()][0]);
    expect(saved.pending.request).toEqual(input);
    expect(saved.pending.digest).toBe(
      createHash("sha256").update(canonicalSongResponsibilityRequest(input)).digest("hex"),
    );
    expect(input).toMatchObject({
      action: "create",
      requestId: "1",
      expectedProvider: selection.provider,
      expectedModel: selection.model,
    });
    return { type: "responsibility", record: record(), nextRequestId: "2" };
  });
  await f.model.submitReview();
  expect(f.model.getSnapshot()).toMatchObject({
    pending: null,
    editor: null,
    notice: "Responsibility saved",
  });
});

it("recovers a lost creation response after unmount with no new create or replacement identity", async () => {
  const f = make();
  await ready(f);
  await fill(f);
  let effects = 0;
  f.execute.mockImplementation(async (input) => {
    if (input.action === "create") {
      effects++;
      throw new Error("lost after commit");
    }
    const snapshot = snapshotResult(input, [record()], "2");
    if (snapshot) return snapshot;
    if (input.action === "recover")
      return { type: "recovery", status: "committed", record: record(), nextRequestId: "2" };
    throw new Error("unexpected mutation");
  });
  await f.model.submitReview();
  const original = f.model.getSnapshot().pending!;
  expect(original.request).toMatchObject({ requestId: "1" });
  f.model.setActive(false);
  const reopened = createResponsibilityModel(selection, f.ports);
  models.push(reopened);
  reopened.setActive(true);
  await vi.waitFor(() =>
    expect(reopened.getSnapshot()).toMatchObject({
      ready: true,
      busy: false,
      pending: null,
      notice: "Original request confirmed",
    }),
  );
  expect(effects).toBe(1);
  expect(f.execute.mock.calls.find(([input]) => input.action === "recover")![0]).toMatchObject({
    requestId: "1",
    expectedDigest: original.digest,
  });
});

it("retries only the saved exact request after read-only not-found reconciliation", async () => {
  const f = make();
  await ready(f);
  await fill(f);
  let first = true;
  const base = f.execute.getMockImplementation()!;
  f.execute.mockImplementation(async (input) => {
    if (input.action === "create" && first) {
      first = false;
      throw new Error("unknown");
    }
    if (input.action === "recover")
      return { type: "recovery", status: "not_found", record: null, nextRequestId: "20" };
    return base(input);
  });
  await f.model.submitReview();
  const pending = f.model.getSnapshot().pending;
  f.model.setText("name", "replacement");
  f.model.newResponsibility();
  expect(f.model.getSnapshot().pending).toBe(pending);
  await f.model.refresh();
  await f.model.retryExact();
  expect(
    f.execute.mock.calls.filter(([input]) => input.action === "create").map(([input]) => input),
  ).toEqual([pending!.request, pending!.request]);
});

it("keeps retired uncertain requests blocked for manual inspection", async () => {
  const f = make();
  await ready(f);
  await fill(f);
  f.execute.mockRejectedValueOnce(new Error("unknown"));
  await f.model.submitReview();
  f.execute.mockImplementation(
    async (input): Promise<SongResponsibilitiesResult> =>
      input.action === "control_snapshot"
        ? { type: "controls", controls: [], nextRequestId: "999" }
        : { type: "recovery", status: "retired", record: null, nextRequestId: "999" },
  );
  await f.model.refresh();
  const count = f.execute.mock.calls.length;
  await f.model.retryExact();
  expect(f.execute).toHaveBeenCalledTimes(count);
  expect(f.model.getSnapshot().pending).not.toBeNull();
});

it("preserves definite host denial separately from uncertain writes", async () => {
  const f = make();
  await ready(f);
  await fill(f);
  f.execute.mockRejectedValueOnce(new ResponsibilityNotAdmittedError("SONG_RESPONSIBILITY_DENIED"));
  await f.model.submitReview();
  expect(f.model.getSnapshot()).toMatchObject({
    pending: null,
    error: "SONG_RESPONSIBILITY_DENIED",
    editor: "new",
  });
});

it("does not dispatch when pre-dispatch durable journal acknowledgement fails", async () => {
  const f = make();
  await ready(f);
  await fill(f);
  f.storage.setItem.mockRejectedValueOnce(new Error("disk unavailable"));
  const before = f.execute.mock.calls.length;
  await f.model.submitReview();
  expect(f.execute).toHaveBeenCalledTimes(before);
  expect(f.model.getSnapshot().pending).not.toBeNull();
  expect(f.model.getSnapshot().draftError).toBe("SONG_RESPONSIBILITY_DRAFT_WRITE_FAILED");
});

it("does not dispatch a confirmation after revoke and regrant of the same target", async () => {
  const f = make();
  await ready(f);
  await fill(f);
  let finish!: (value: boolean) => void;
  f.ports.confirm = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  const pending = f.model.submitReview();
  f.setCurrent(false);
  f.changeAuthority();
  f.setCurrent(true);
  finish(true);
  await pending;
  expect(f.execute.mock.calls.some(([input]) => input.action === "create")).toBe(false);
});

it("drops same-route old confirmation after hide and reopen", async () => {
  const f = make();
  await ready(f);
  await fill(f);
  let finish!: (value: boolean) => void;
  f.ports.confirm = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  const pending = f.model.submitReview();
  f.model.setActive(false);
  f.model.setActive(true);
  finish(true);
  await pending;
  expect(f.execute.mock.calls.some(([input]) => input.action === "create")).toBe(false);
});

it("drops late snapshots and rejects foreign canonical response targets", async () => {
  const f = make();
  let finish!: (value: SongResponsibilitiesResult) => void;
  f.execute.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  f.model.setActive(true);
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  f.model.setActive(false);
  finish({ type: "controls", controls: [control(record())], nextRequestId: "1" });
  await Promise.resolve();
  expect(f.model.getSnapshot().records).toEqual([]);
  expect(f.model.getSnapshot().controls).toEqual([]);
  f.execute.mockResolvedValue({
    type: "controls",
    controls: [control(record({ target: { ...record().target, workspaceId: "foreign" } }))],
    nextRequestId: "1",
  });
  f.model.setActive(true);
  await vi.waitFor(() => expect(f.model.getSnapshot().error).toBe("SONG_RESPONSIBILITY_DENIED"));
  expect(f.model.getSnapshot().records).toEqual([]);
});

it("retains separate create and edit drafts through selection changes and recreation", async () => {
  const f = make([record()]);
  await ready(f);
  f.model.setText("objective", "unsaved new outcome");
  f.model.edit(record().id);
  f.model.setText("objective", "unsaved edited outcome");
  f.model.newResponsibility();
  expect(f.model.getSnapshot().form.objective).toBe("unsaved new outcome");
  f.model.edit(record().id);
  expect(f.model.getSnapshot().form.objective).toBe("unsaved edited outcome");
  await vi.waitFor(() => expect(f.model.getSnapshot().savingDraft).toBe(false));
  f.model.setActive(false);
  const reopened = createResponsibilityModel(selection, f.ports);
  models.push(reopened);
  reopened.setActive(true);
  await vi.waitFor(() => expect(reopened.getSnapshot().ready).toBe(true));
  expect(reopened.getSnapshot().form.objective).toBe("unsaved edited outcome");
});

it("captures only the reviewed exact source operation after schema review", async () => {
  const f = make();
  await ready(f);
  await fill(f);
  f.model.cancelReview();
  await f.model.loadSources();
  f.model.setText("sourceServer", "mail");
  await f.model.inspectSource();
  f.model.setText("sourceOperation", "tool:lookup");
  f.model.setText("sourceArguments", '{"folder":"reviewed-folder"}');
  await f.model.captureSource();
  expect(
    f.connections.mock.calls.some(([input]) => input.action === "capture_monitor_source"),
  ).toBe(false);
  await f.model.describeSource();
  await f.model.captureSource();
  expect(f.model.getSnapshot().form.sources).toEqual([source]);
  expect(
    f.connections.mock.calls.find(([input]) => input.action === "capture_monitor_source")![0],
  ).toMatchObject({
    operation: source.operation,
    expectedCatalogRevision: 2,
    expectedConfigRevision: source.configRevision,
  });
  expect(
    f.connections.mock.calls.some(([input]) =>
      ["run_action", "decide_action", "set_tool"].includes(input.action),
    ),
  ).toBe(false);
});

it("does not use an earlier valid JSON value when the current arguments are invalid", async () => {
  const f = make();
  await ready(f);
  await fill(f);
  f.model.cancelReview();
  await f.model.loadSources();
  f.model.setText("sourceServer", "mail");
  await f.model.inspectSource();
  f.model.setText("sourceOperation", "tool:lookup");
  await f.model.describeSource();
  f.model.setText("sourceArguments", '{"folder":');
  await f.model.captureSource();
  expect(
    f.connections.mock.calls.some(([input]) => input.action === "capture_monitor_source"),
  ).toBe(false);
});

it("keeps exact-run Stop with its existing owner and separate from pause/completion", async () => {
  const running = record({
    status: "working",
    activeWake: {
      id: "wake",
      revision: 1,
      scheduleId: "schedule-one",
      runId: "exact-run",
      phase: "admitted",
    },
  });
  const f = make([running]);
  await ready(f);
  await f.model.stop(running.id);
  expect(f.ports.exactStop).toHaveBeenCalledWith(selection, running);
  expect(
    f.execute.mock.calls.some(
      ([input]) => !["snapshot", "control_snapshot"].includes(input.action),
    ),
  ).toBe(false);
});

it("uses the reviewed revision for edit and retains explicit state-control requests", async () => {
  const f = make([record()]);
  await ready(f);
  f.model.edit(record().id);
  f.model.setText("name", "Edited responsibility");
  f.model.review();
  expect(f.model.getSnapshot().review).toMatchObject({
    action: "edit",
    id: record().id,
    expectedRevision: 1,
    expectedProvider: selection.provider,
    expectedModel: selection.model,
  });
  f.model.cancelReview();
  await f.model.changeState(record().id, "pause");
  expect(f.execute.mock.calls.at(-1)![0]).toMatchObject({
    action: "pause",
    id: record().id,
    expectedRevision: 1,
  });
});

it("matches the host canonical digest independent of JSON argument key order", () => {
  const intent = {
    action: "create" as const,
    requestId: "1",
    target: record().target,
    expectedProvider: selection.provider,
    expectedModel: selection.model,
    name: "Name",
    objective: "Objective",
    updateCriteria: "Changes",
    sourceCeiling: [],
    nextWakeAt,
    budget: record().budget,
  };
  expect(responsibilityIntentDigest(intent)).toBe(
    createHash("sha256").update(canonicalSongResponsibilityRequest(intent)).digest("hex"),
  );
});

it("retains the original unknown request when the same canonical agent changes model", async () => {
  const f = make();
  await ready(f);
  await fill(f);
  f.execute.mockRejectedValueOnce(new Error("lost after dispatch"));
  await f.model.submitReview();
  const original = f.model.getSnapshot().pending!;
  f.model.setActive(false);
  const reopened = createResponsibilityModel({ ...selection, model: "replacement-model" }, f.ports);
  models.push(reopened);
  reopened.setActive(true);
  await vi.waitFor(() =>
    expect(reopened.getSnapshot()).toMatchObject({
      ready: true,
      busy: false,
      recovery: "not_found",
    }),
  );
  expect(reopened.getSnapshot().pending).toEqual(original);
  reopened.newResponsibility();
  expect(reopened.getSnapshot().pending).toEqual(original);
  expect(f.execute.mock.calls.filter(([input]) => input.action === "create")).toHaveLength(1);
});

it("retains unsaved edits through state controls and requires explicit reload of changed revisions", async () => {
  const f = make([record()]);
  await ready(f);
  f.model.setText("objective", "Unsaved new responsibility draft");
  f.model.edit(record().id);
  f.model.setText("name", "Unsaved edited name");
  await f.model.changeState(record().id, "pause");
  expect(f.model.getSnapshot().form.name).toBe("Unsaved edited name");
  f.model.review();
  expect(f.model.getSnapshot().error).toContain("SONG_RESPONSIBILITY_REVISION_CHANGED");
  const current = record({ revision: 2, desiredState: "paused", status: "paused" });
  f.execute.mockImplementation(async (input) => snapshotResult(input, [current], "3")!);
  await f.model.reloadSavedVersion();
  expect(f.model.getSnapshot().form.name).toBe(current.name);
  f.model.newResponsibility();
  expect(f.model.getSnapshot().form.objective).toBe("Unsaved new responsibility draft");
});

it("discards a late source seal after same-target revocation rather than adding it to the draft", async () => {
  const f = make();
  await ready(f);
  await fill(f);
  f.model.cancelReview();
  await f.model.loadSources();
  f.model.setText("sourceServer", "mail");
  await f.model.inspectSource();
  f.model.setText("sourceOperation", "tool:lookup");
  await f.model.describeSource();
  let finish!: (value: Awaited<ReturnType<typeof f.ports.connections>>) => void;
  f.connections.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = f.model.captureSource();
  f.setCurrent(false);
  f.changeAuthority();
  f.setCurrent(true);
  finish({ type: "monitor-source", source });
  await pending;
  expect(f.model.getSnapshot().form.sources).toEqual([]);
});

it("accepts host-canonical JSON key order while refusing changed argument scope", async () => {
  const f = make();
  await ready(f);
  await fill(f);
  f.model.cancelReview();
  await f.model.loadSources();
  f.model.setText("sourceServer", "mail");
  await f.model.inspectSource();
  f.model.setText("sourceOperation", "tool:lookup");
  await f.model.describeSource();
  f.model.setText("sourceArguments", '{"folder":"reviewed-folder","account":"reviewed-account"}');
  const exact = {
    ...source,
    operation: {
      kind: "tool" as const,
      name: "lookup",
      arguments: { account: "reviewed-account", folder: "reviewed-folder" },
    },
  };
  f.connections.mockResolvedValueOnce({ type: "monitor-source", source: exact });
  await f.model.captureSource();
  expect(f.model.getSnapshot().form.sources).toEqual([exact]);
  f.connections.mockResolvedValueOnce({
    type: "monitor-source",
    source: {
      ...exact,
      operation: {
        ...exact.operation,
        arguments: { account: "foreign-account", folder: "reviewed-folder" },
      },
    },
  });
  await f.model.captureSource();
  expect(f.model.getSnapshot().form.sources).toEqual([exact]);
  expect(f.model.getSnapshot().error).toBe("SONG_RESPONSIBILITY_DENIED");
});
