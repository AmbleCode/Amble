import { expect, test, vi } from "vitest";
import type { SessionOutboundMessage } from "../../../server/messages.js";
import { rejectPreparseFrame, type PreparseSessionAuthority } from "./index.js";

function authority(overrides: Partial<PreparseSessionAuthority> = {}): PreparseSessionAuthority {
  return {
    allowsOwnerAccountTransfer: () => true,
    allowsHarnessExperiments: () => true,
    allowsSidebarSync: () => true,
    allowsSongCapability: () => true,
    ...overrides,
  };
}

function setup(limits: Partial<PreparseSessionAuthority> = {}, hasAuthority = true) {
  const emitted: SessionOutboundMessage[] = [];
  return {
    emitted,
    run: (parsed: unknown) =>
      rejectPreparseFrame({
        parsed,
        authority: hasAuthority ? authority(limits) : undefined,
        reply: (message) => emitted.push(message),
      }),
  };
}

function transfer(requestId = "r1") {
  return { type: "session", message: { type: "owner.accounts.transfer.request", requestId } };
}

test("ignores frames that are not a session envelope", () => {
  const { run } = setup();
  expect(run({ type: "hello" })).toBe(false);
  expect(run(null)).toBe(false);
  expect(run({ type: "session", message: { type: "workspace.list.request" } })).toBe(false);
});

test("refuses an owner transfer before parsing when owner authority is absent", () => {
  const { run, emitted } = setup({ allowsOwnerAccountTransfer: () => false });
  expect(run(transfer())).toBe(true);
  expect(emitted).toEqual([
    {
      type: "rpc_error",
      payload: {
        requestId: "r1",
        requestType: "owner.accounts.transfer.request",
        error: "OWNER_ACCOUNT_DENIED",
        code: "permission_denied",
      },
    },
  ]);
});

test("lets an authorized owner transfer proceed", () => {
  const { run, emitted } = setup();
  expect(run(transfer())).toBe(false);
  expect(emitted).toEqual([]);
});

test("refuses harness experiment requests without owner authority", () => {
  const { run, emitted } = setup({ allowsHarnessExperiments: () => false });
  expect(
    run({ type: "session", message: { type: "harness_experiment_get_request", requestId: "h1" } }),
  ).toBe(true);
  expect(emitted[0]).toMatchObject({
    type: "rpc_error",
    payload: { requestId: "h1", code: "HARNESS_EXPERIMENT_DENIED" },
  });
});

test.each([
  ["song.bots.request", "SONG_BOTS_DENIED"],
  ["song.run-audit.request", "SONG_RUN_AUDIT_DENIED"],
])("refuses %s before parsing without Owner Bots authority", (type, code) => {
  const message = {
    type,
    requestId: "b1",
    get request(): never {
      throw new Error("must not parse denied input");
    },
  };
  for (const hasAuthority of [true, false]) {
    const { run, emitted } = setup({ allowsSongCapability: () => false }, hasAuthority);
    expect(run({ type: "session", message })).toBe(true);
    expect(emitted).toEqual([
      { type: "rpc_error", payload: { requestId: "b1", requestType: type, code, error: code } },
    ]);
  }
});

test.each([
  ["song.bots.request", { action: "list" }],
  ["song.run-audit.request", { action: "query", query: {} }],
])("lets a valid %s from an Owner through", (type, request) => {
  const { run, emitted } = setup();
  expect(run({ type: "session", message: { type, requestId: "b2", request } })).toBe(false);
  expect(emitted).toEqual([]);
});

test("bounds the correlation id before echoing it", () => {
  const { run, emitted } = setup({ allowsOwnerAccountTransfer: () => false });
  expect(run(transfer("x".repeat(201)))).toBe(true);
  expect(emitted).toEqual([]);
});

test("sidebar sync distinguishes denial from an invalid body", () => {
  const denied = setup({ allowsSidebarSync: () => false });
  expect(
    denied.run({
      type: "session",
      message: { type: "sidebar.sync.exchange.request", requestId: "s1", changes: {} },
    }),
  ).toBe(true);
  expect(denied.emitted[0]).toMatchObject({ payload: { code: "permission_denied" } });

  const invalid = setup();
  expect(
    invalid.run({
      type: "session",
      message: { type: "sidebar.sync.exchange.request", requestId: "s2", changes: "no" },
    }),
  ).toBe(true);
  expect(invalid.emitted[0]).toMatchObject({ payload: { code: "SIDEBAR_SYNC_INVALID" } });

  const valid = setup();
  expect(
    valid.run({
      type: "session",
      message: { type: "sidebar.sync.exchange.request", requestId: "s3", changes: {} },
    }),
  ).toBe(false);
  expect(valid.emitted).toEqual([]);
});

test("a frame with no attached session fails closed for guarded families", () => {
  const { run } = setup({}, false);
  expect(run(transfer())).toBe(true);
  expect(
    run({ type: "session", message: { type: "harness_experiment_set_request", requestId: "h2" } }),
  ).toBe(true);
  expect(
    run({ type: "session", message: { type: "sidebar.sync.exchange.request", requestId: "s4" } }),
  ).toBe(true);
});

test("the reply adapter is called at most once per frame", () => {
  const reply = vi.fn();
  rejectPreparseFrame({
    parsed: transfer(),
    authority: undefined,
    reply,
  });
  expect(reply).toHaveBeenCalledOnce();
});
