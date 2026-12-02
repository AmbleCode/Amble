import { afterEach, expect, it, vi } from "vitest";
import type {
  SongResponsibilitiesRequest,
  SongResponsibilitiesResult,
  SongResponsibilityControlReceipt,
} from "@getpaseo/protocol/song-responsibilities";
import { createResponsibilityModel } from "./model";
import { responsibilityIntentDigest } from "./draft";
import { control, fixture, fill, ready, record, selection, snapshotResult } from "./test-fixture";

const models: ReturnType<typeof createResponsibilityModel>[] = [];
afterEach(() => {
  for (const model of models.splice(0)) model.setActive(false);
});
const restricted = record({ id: "restricted-record", name: "PRIVATE_REVOKED_NAME" });
const summary = (value = restricted) => control(value, "SONG_RESPONSIBILITY_PRIVATE_UNAVAILABLE");
function make() {
  const f = fixture();
  models.push(f.model);
  f.execute.mockImplementation(async (input) => {
    if (input.action === "control_snapshot")
      return { type: "controls", controls: [summary()], nextRequestId: "1" };
    throw new Error("Unexpected private read or mutation");
  });
  return f;
}
function receipt(
  request: SongResponsibilitiesRequest,
  patch: Partial<SongResponsibilityControlReceipt> = {},
): SongResponsibilityControlReceipt {
  if (request.action !== "pause" && request.action !== "complete")
    throw new Error("Expected control intent");
  return {
    type: "control_receipt",
    requestId: request.requestId,
    digest: responsibilityIntentDigest(request),
    status: "committed",
    control: summary(
      record({
        ...restricted,
        revision: 2,
        status: "working",
        desiredState: request.action === "pause" ? "paused" : "complete",
      }),
    ),
    nextRequestId: "2",
    ...patch,
  };
}
async function reopen(f: ReturnType<typeof fixture>) {
  f.model.setActive(false);
  const model = createResponsibilityModel(selection, f.ports);
  models.push(model);
  model.setActive(true);
  await vi.waitFor(() => expect(model.getSnapshot()).toMatchObject({ ready: true, busy: false }));
  return model;
}

it("keeps revoked and raced private rows separate while admitting every valid record independently", async () => {
  const f = make();
  const first = record({ id: "valid-first" });
  const raced = record({ id: "source-revoked-after-directory" });
  const last = record({ id: "valid-last" });
  f.execute.mockImplementation(async (input) => {
    if (input.action === "control_snapshot")
      return {
        type: "controls",
        controls: [summary(), control(first), control(raced), control(last)],
        nextRequestId: "1",
      };
    if (input.action === "snapshot" && input.recordId === raced.id)
      throw new Error("SONG_RESPONSIBILITY_PRIVATE_UNAVAILABLE");
    const result = snapshotResult(input, [first, last]);
    if (result) return result;
    throw new Error("Unexpected mutation");
  });
  await ready(f);
  expect(f.model.getSnapshot().records.map((entry) => entry.id)).toEqual([first.id, last.id]);
  expect(f.model.getSnapshot().controls).toHaveLength(4);
  expect(f.model.getSnapshot().privateErrors).toEqual({
    [raced.id]: "SONG_RESPONSIBILITY_PRIVATE_UNAVAILABLE",
  });
  expect(
    f.execute.mock.calls.filter(([input]) => input.action === "snapshot").map(([input]) => input),
  ).toEqual(
    [first, raced, last].map(({ id }) => ({
      action: "snapshot",
      target: first.target,
      recordId: id,
    })),
  );
  f.model.edit(restricted.id);
  await f.model.changeState(restricted.id, "resume");
  await f.model.stop(restricted.id);
  expect(f.ports.exactStop).not.toHaveBeenCalled();
  expect(
    f.execute.mock.calls.some(
      ([input]) => !["snapshot", "control_snapshot"].includes(input.action),
    ),
  ).toBe(false);
});

it.each(["pause", "complete"] as const)(
  "recovers an uncertain restricted %s by the same saved identity after reload",
  async (action) => {
    const f = make();
    await ready(f);
    const base = f.execute.getMockImplementation()!;
    let original: SongResponsibilitiesRequest | undefined;
    f.execute.mockImplementation(async (input) => {
      if (input.action === action) {
        original = input;
        const saved = JSON.parse([...f.values.values()][0]!);
        expect(saved.pending.request).toEqual(input);
        expect(saved.pending.digest).toBe(responsibilityIntentDigest(input));
        throw new Error("Lost after host commit");
      }
      if (input.action === "recover")
        return receipt(original!, {
          control: summary(
            record({ ...restricted, revision: 4, desiredState: "active", status: "working" }),
          ),
        });
      return base(input);
    });
    await f.model.changeState(restricted.id, action);
    const pending = f.model.getSnapshot().pending!;
    expect(pending.request).toMatchObject({
      action,
      id: restricted.id,
      expectedRevision: 1,
      requestId: "1",
    });
    expect(f.ports.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining(`Responsibility ${restricted.id}`),
      }),
    );
    expect(JSON.stringify(vi.mocked(f.ports.confirm).mock.calls)).not.toContain(restricted.name);
    const model = await reopen(f);
    expect(model.getSnapshot()).toMatchObject({
      pending: null,
      notice: "Original control decision confirmed; private details remain unavailable",
    });
    expect(model.getSnapshot().records).toEqual([]);
    expect(model.getSnapshot().controls[0]).toMatchObject({
      revision: 4,
      desiredState: "active",
      status: "working",
    });
    expect(f.execute.mock.calls.filter(([input]) => input.action === action)).toHaveLength(1);
    expect(f.execute.mock.calls.find(([input]) => input.action === "recover")![0]).toMatchObject({
      requestId: "1",
      expectedDigest: pending.digest,
    });
    expect(JSON.parse([...f.values.values()][0]!).pending).toBeNull();
  },
);

it("retains prepared cleanup through reload and confirms only an explicit committed receipt", async () => {
  const f = make();
  await ready(f);
  const base = f.execute.getMockImplementation()!;
  let original: SongResponsibilitiesRequest | undefined;
  let committed = false;
  f.execute.mockImplementation(async (input) => {
    if (input.action === "complete") {
      original = input;
      return receipt(input, { status: "prepared" });
    }
    if (input.action === "recover")
      return receipt(original!, { status: committed ? "committed" : "prepared" });
    return base(input);
  });
  await f.model.changeState(restricted.id, "complete");
  const pending = f.model.getSnapshot().pending;
  expect(f.model.getSnapshot()).toMatchObject({
    pending,
    recovery: "prepared",
    notice: "Control decision is prepared; inspect the original request to confirm",
  });
  const model = await reopen(f);
  expect(model.getSnapshot().pending).toEqual(pending);
  expect(model.getSnapshot().controls[0]).toMatchObject({
    desiredState: "complete",
    status: "working",
  });
  expect(f.execute.mock.calls.filter(([input]) => input.action === "complete")).toHaveLength(1);
  committed = true;
  await model.refresh();
  expect(model.getSnapshot().pending).toBeNull();
  expect(model.getSnapshot().controls[0]!.status).toBe("working");
});

it.each(["request", "digest", "record", "target", "revision"] as const)(
  "keeps the journal unresolved for a mismatched redacted %s receipt",
  async (mismatch) => {
    const f = make();
    await ready(f);
    f.execute.mockImplementation(async (input) => {
      const result = receipt(input);
      if (mismatch === "request") result.requestId = "99";
      if (mismatch === "digest") result.digest = "f".repeat(64);
      if (mismatch === "record") result.control.id = "different-record";
      if (mismatch === "target")
        result.control.target = { ...result.control.target, workspaceId: "foreign" };
      if (mismatch === "revision") result.control.revision = 0;
      return result;
    });
    await f.model.changeState(restricted.id, "pause");
    expect(f.model.getSnapshot().pending?.request.action).toBe("pause");
    expect(f.model.getSnapshot().notice).toBeNull();
    expect(JSON.parse([...f.values.values()][0]!).pending.request.action).toBe("pause");
  },
);

it("clears previously admitted private data when admin authorization is denied during a later private read", async () => {
  const f = make();
  const first = record({ id: "first" });
  const second = record({ id: "second" });
  let deny!: (error: Error) => void;
  f.execute.mockImplementation(async (input): Promise<SongResponsibilitiesResult> => {
    if (input.action === "control_snapshot")
      return { type: "controls", controls: [control(first), control(second)], nextRequestId: "1" };
    if (input.action === "snapshot" && input.recordId === first.id)
      return { type: "snapshot", records: [first], nextRequestId: "1" };
    return new Promise<SongResponsibilitiesResult>((_resolve, reject) => {
      deny = reject;
    });
  });
  f.model.setActive(true);
  await vi.waitFor(() => expect(deny).toBeTypeOf("function"));
  expect(f.model.getSnapshot().records).toEqual([first]);
  deny(new Error("SONG_RESPONSIBILITY_DENIED"));
  await vi.waitFor(() => expect(f.model.getSnapshot().busy).toBe(false));
  expect(f.model.getSnapshot()).toMatchObject({
    records: [],
    controls: [],
    controlsReady: false,
    nextRequestId: null,
    error: "SONG_RESPONSIBILITY_DENIED",
  });
  await f.model.changeState(first.id, "pause");
  expect(f.ports.confirm).not.toHaveBeenCalled();
});

it("does not dispatch a restricted control after admin revoke and regrant during confirmation", async () => {
  const f = make();
  await ready(f);
  let finish!: (approved: boolean) => void;
  f.ports.confirm = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  const work = f.model.changeState(restricted.id, "complete");
  f.setCurrent(false);
  f.changeAuthority();
  f.setCurrent(true);
  finish(true);
  await work;
  expect(f.execute.mock.calls.map(([input]) => input.action)).toEqual(["control_snapshot"]);
  expect(f.model.getSnapshot().pending).toBeNull();
});

it("retains an uncertain control journal without recovering private data when reload loses current admin access", async () => {
  const f = make();
  await ready(f);
  f.execute.mockRejectedValueOnce(new Error("Transport lost after dispatch"));
  await f.model.changeState(restricted.id, "pause");
  const pending = f.model.getSnapshot().pending;
  f.execute.mockRejectedValue(new Error("SONG_RESPONSIBILITY_DENIED"));
  const model = await reopen(f);
  expect(model.getSnapshot()).toMatchObject({
    pending,
    records: [],
    controls: [],
    controlsReady: false,
  });
  expect(f.execute.mock.calls.some(([input]) => input.action === "recover")).toBe(false);
  const before = f.execute.mock.calls.length;
  await model.retryExact();
  expect(f.execute).toHaveBeenCalledTimes(before);
});

it("does not accept an outgoing redacted receipt after the owner context is revoked", async () => {
  const f = make();
  await ready(f);
  let finish!: (result: SongResponsibilitiesResult) => void;
  let request!: SongResponsibilitiesRequest;
  f.execute.mockImplementation((input) => {
    request = input;
    return new Promise((resolve) => {
      finish = resolve;
    });
  });
  const work = f.model.changeState(restricted.id, "pause");
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  f.setCurrent(false);
  f.changeAuthority();
  f.model.setActive(false);
  finish(receipt(request));
  await work;
  expect(f.model.getSnapshot()).toMatchObject({ controls: [], records: [], notice: null });
  expect(f.model.getSnapshot().pending?.request).toEqual(request);
});

it("keeps the original journal if committed redacted receipt persistence fails", async () => {
  const f = make();
  await ready(f);
  f.execute.mockImplementation(async (input) => receipt(input));
  const write = f.storage.setItem.getMockImplementation()!;
  f.storage.setItem.mockImplementation(async (key, value) => {
    if (JSON.parse(value).pending === null) throw new Error("Device write failed");
    await write(key, value);
  });
  await f.model.changeState(restricted.id, "complete");
  expect(f.model.getSnapshot().pending?.request.action).toBe("complete");
  expect(JSON.parse([...f.values.values()][0]!).pending.request.action).toBe("complete");
  expect(f.model.getSnapshot().draftError).toBe("SONG_RESPONSIBILITY_DRAFT_WRITE_FAILED");
});

it("retains private edit drafts through source loss without admitting stale form callbacks", async () => {
  const f = fixture([restricted]);
  models.push(f.model);
  await ready(f);
  f.model.edit(restricted.id);
  f.model.setText("name", "PRIVATE_UNSAVED_EDIT");
  await vi.waitFor(() => expect(f.model.getSnapshot().savingDraft).toBe(false));
  f.execute.mockImplementation(async (input) => {
    if (input.action === "control_snapshot")
      return { type: "controls", controls: [summary()], nextRequestId: "1" };
    throw new Error("Unexpected private access");
  });
  await f.model.refresh();
  f.model.review();
  f.model.setText("name", "Stale form callback");
  expect(f.model.getSnapshot().form.name).toBe("PRIVATE_UNSAVED_EDIT");
  expect(f.model.getSnapshot().records).toEqual([]);
  expect(f.model.getSnapshot().review).toBeNull();
  const reopened = await reopen(f);
  expect(reopened.getSnapshot().form.name).toBe("PRIVATE_UNSAVED_EDIT");
  expect(reopened.getSnapshot().records).toEqual([]);
});

it.each(["create", "edit"] as const)(
  "never confirms a %s from a redacted control receipt",
  async (action) => {
    const f = fixture(action === "edit" ? [restricted] : []);
    models.push(f.model);
    await ready(f);
    if (action === "edit") f.model.edit(restricted.id);
    await fill(f);
    f.execute.mockImplementation(async (input) => {
      if (input.action !== action) throw new Error("Unexpected intent");
      return {
        type: "control_receipt",
        requestId: input.requestId,
        digest: responsibilityIntentDigest(input),
        status: "committed",
        control: summary(),
        nextRequestId: "2",
      };
    });
    await f.model.submitReview();
    expect(f.model.getSnapshot().pending?.request.action).toBe(action);
    expect(f.model.getSnapshot().notice).toBeNull();
  },
);

it("removes old private details but keeps an uncertain edit journal after typed private denial", async () => {
  const f = fixture([restricted]);
  models.push(f.model);
  await ready(f);
  f.model.edit(restricted.id);
  await fill(f);
  f.execute.mockRejectedValueOnce(new Error("SONG_RESPONSIBILITY_PRIVATE_UNAVAILABLE"));
  await f.model.submitReview();
  expect(f.model.getSnapshot()).toMatchObject({
    records: [],
    notice: null,
    error: "SONG_RESPONSIBILITY_PRIVATE_UNAVAILABLE",
  });
  expect(f.model.getSnapshot().controls[0]!.code).toBe("SONG_RESPONSIBILITY_PRIVATE_UNAVAILABLE");
  expect(f.model.getSnapshot().pending?.request.action).toBe("edit");
});
