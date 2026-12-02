import { expect, it, vi } from "vitest";
import { createResetController } from "./reset-model";
import type { UsageResetOutcome } from "@getpaseo/protocol/usage-resets";

function fixture() {
  let stored: string | null = null;
  const ports = {
    load: vi.fn(async () => stored),
    save: vi.fn(async (key: string | null) => {
      stored = key;
    }),
    createKey: vi.fn(() => "attempt-one"),
    consume: vi.fn(async (): Promise<UsageResetOutcome> => "reset"),
    refresh: vi.fn(async () => {}),
  };
  return { ports, controller: createResetController(ports), stored: () => stored };
}
it("cancel does not create a key or consume anything", async () => {
  const f = fixture();
  await f.controller.execute(async () => false);
  expect(f.ports.consume).not.toHaveBeenCalled();
  expect(f.stored()).toBeNull();
  expect(f.controller.getState()).toEqual({ status: "idle" });
});
it("persists first and retains the same key across unknown results and restart", async () => {
  const f = fixture();
  f.ports.consume.mockRejectedValueOnce(new Error("lost connection"));
  await f.controller.execute(async () => true);
  expect(f.controller.getState()).toEqual({ status: "unknown" });
  expect(f.stored()).toBe("attempt-one");
  const restarted = createResetController(f.ports);
  f.ports.consume.mockResolvedValue("alreadyRedeemed");
  await restarted.execute(async () => true);
  expect(f.ports.consume.mock.calls).toEqual([["attempt-one"], ["attempt-one"]]);
  expect(f.ports.createKey).toHaveBeenCalledOnce();
  expect(restarted.getState()).toEqual({
    status: "complete",
    outcome: "alreadyRedeemed",
    refreshFailed: false,
    storageFailed: false,
  });
});
it("locks duplicate clicks even while confirmation is open", async () => {
  const f = fixture();
  let confirm!: (value: boolean) => void;
  const first = f.controller.execute(
    () =>
      new Promise((resolve) => {
        confirm = resolve;
      }),
  );
  await vi.waitFor(() => expect(f.controller.getState().status).toBe("confirming"));
  await f.controller.execute(async () => true);
  expect(f.ports.consume).not.toHaveBeenCalled();
  confirm(true);
  await first;
  expect(f.ports.consume).toHaveBeenCalledOnce();
});
it("distinguishes confirmed redemption from failed usage refresh", async () => {
  const f = fixture();
  f.ports.refresh.mockRejectedValue(new Error("offline"));
  await f.controller.execute(async () => true);
  expect(f.controller.getState()).toEqual({
    status: "complete",
    outcome: "reset",
    refreshFailed: true,
    storageFailed: false,
  });
});
it("does not consume when persistence fails, and explicitly recovers", async () => {
  const f = fixture();
  f.ports.save.mockRejectedValueOnce(new Error("storage"));
  await f.controller.execute(async () => true);
  expect(f.ports.consume).not.toHaveBeenCalled();
  expect(f.controller.getState().status).toBe("failed");
  await f.controller.recover();
  await f.controller.execute(async () => true);
  expect(f.ports.consume).toHaveBeenCalledOnce();
});
it("recovers storage read errors without discarding a pending attempt", async () => {
  const f = fixture();
  f.ports.consume.mockRejectedValueOnce(new Error("offline"));
  await f.controller.execute(async () => true);
  f.ports.load.mockRejectedValueOnce(new Error("storage"));
  const restarted = createResetController(f.ports);
  await vi.waitFor(() => expect(restarted.getState().status).toBe("failed"));
  await restarted.recover();
  expect(restarted.getState().status).toBe("unknown");
  await restarted.execute(async () => true);
  expect(f.ports.consume.mock.calls).toEqual([["attempt-one"], ["attempt-one"]]);
});
it("confirmation and key-generation failures exit busy state before dispatch", async () => {
  const f = fixture();
  await f.controller.execute(async () => {
    throw new Error("dialog");
  });
  expect(f.controller.getState().status).toBe("failed");
  expect(f.ports.consume).not.toHaveBeenCalled();
  await f.controller.recover();
  f.ports.createKey.mockImplementation(() => {
    throw new Error("rng");
  });
  await f.controller.execute(async () => true);
  expect(f.controller.getState().status).toBe("failed");
  expect(f.ports.consume).not.toHaveBeenCalled();
});

it("keeps confirmed outcome and blocks fresh resets until history can be saved", async () => {
  const f = fixture();
  f.ports.save.mockImplementationOnce(async () => {}).mockRejectedValueOnce(new Error("storage"));
  await f.controller.execute(async () => true);
  expect(f.controller.getState()).toMatchObject({
    status: "complete",
    outcome: "reset",
    storageFailed: true,
  });
  await f.controller.execute(async () => true);
  expect(f.ports.consume).toHaveBeenCalledOnce();
  await f.controller.recover();
  expect(f.controller.getState()).toMatchObject({ status: "complete", storageFailed: false });
});
