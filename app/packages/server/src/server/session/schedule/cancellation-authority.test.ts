import { expect, test, vi } from "vitest";
import {
  captureScheduleCancellationAuthority,
  type ScheduleCancellationTarget,
} from "./cancellation-authority.js";

const scope = { scheduleId: "schedule", runId: "run", agentId: "agent", workspaceId: "workspace" };
function gate() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function fixture() {
  let caller: string | null = "requesting-session-A";
  let target: ScheduleCancellationTarget | null = { ownerKey: "owner-A", workspaceId: "workspace" };
  const storedCurrent = vi.fn(
    async (_agentId: string, _original: ScheduleCancellationTarget) => true,
  );
  const workspaceCurrent = vi.fn(async (_workspaceId: string) => true);
  const ports = {
    callerKey: () => caller,
    target: vi.fn(() => target),
    storedCurrent,
    workspaceCurrent,
  };
  return {
    ports,
    storedCurrent,
    workspaceCurrent,
    setCaller: (value: string | null) => {
      caller = value;
    },
    setTarget: (value: ScheduleCancellationTarget | null) => {
      target = value;
    },
  };
}

test("a request captures one caller and immutable original target across queued admission", async () => {
  const f = fixture();
  const authority = captureScheduleCancellationAuthority(f.ports);
  const first = await authority.authorizeCurrentCaller(scope);
  first.assertCurrent();
  const queued = await authority.authorizeCurrentCaller({ ...scope });
  queued.assertCurrent();
  expect(f.storedCurrent).toHaveBeenCalledTimes(2);
  expect(f.storedCurrent).toHaveBeenCalledWith(
    "agent",
    expect.objectContaining({ ownerKey: "owner-A", ...scope }),
  );
  expect(Object.isFrozen(f.storedCurrent.mock.calls[0]?.[1])).toBe(true);
});

test("a revoked requester cannot create an admission proof", () => {
  const f = fixture();
  f.setCaller(null);
  expect(() => captureScheduleCancellationAuthority(f.ports)).toThrow("SCHEDULE_RUN_CANCEL_DENIED");
  expect(f.ports.target).not.toHaveBeenCalled();
  expect(f.storedCurrent).not.toHaveBeenCalled();
});

test.each(["scheduleId", "runId", "agentId", "workspaceId"] as const)(
  "queued admission cannot replace the captured %s",
  async (field) => {
    const f = fixture();
    const authority = captureScheduleCancellationAuthority(f.ports);
    await authority.authorizeCurrentCaller(scope);
    await expect(
      authority.authorizeCurrentCaller({ ...scope, [field]: "replacement" }),
    ).rejects.toThrow("SCHEDULE_RUN_CANCEL_DENIED");
    expect(f.storedCurrent).toHaveBeenCalledOnce();
  },
);

test.each(["caller", "owner", "workspace", "missing-target"] as const)(
  "a final synchronous %s change invalidates the admitted proof",
  async (change) => {
    const f = fixture();
    const authority = captureScheduleCancellationAuthority(f.ports);
    const proof = await authority.authorizeCurrentCaller(scope);
    if (change === "caller") f.setCaller("another-allowed-session");
    if (change === "owner") f.setTarget({ ownerKey: "owner-B", workspaceId: "workspace" });
    if (change === "workspace")
      f.setTarget({ ownerKey: "owner-A", workspaceId: "different-workspace" });
    if (change === "missing-target") f.setTarget(null);
    expect(proof.assertCurrent).toThrow("SCHEDULE_RUN_CANCEL_DENIED");
    expect(authority.assertCurrent).toThrow("SCHEDULE_RUN_CANCEL_DENIED");
  },
);

test("caller revocation during a durable metadata read prevents later scope checks", async () => {
  const f = fixture();
  const entered = gate();
  const release = gate();
  f.storedCurrent.mockImplementation(async () => {
    entered.resolve();
    await release.promise;
    return true;
  });
  const authority = captureScheduleCancellationAuthority(f.ports);
  const pending = authority.authorizeCurrentCaller(scope);
  const denied = expect(pending).rejects.toThrow("SCHEDULE_RUN_CANCEL_DENIED");
  await entered.promise;
  f.setCaller(null);
  release.resolve();
  await denied;
  expect(f.workspaceCurrent).not.toHaveBeenCalled();
});

test("an owner replacement during workspace lookup cannot be adopted by a queued reread", async () => {
  const f = fixture();
  const entered = gate();
  const release = gate();
  f.workspaceCurrent.mockImplementation(async () => {
    entered.resolve();
    await release.promise;
    return true;
  });
  const authority = captureScheduleCancellationAuthority(f.ports);
  const pending = authority.authorizeCurrentCaller(scope);
  const denied = expect(pending).rejects.toThrow("SCHEDULE_RUN_CANCEL_DENIED");
  await entered.promise;
  f.setTarget({ ownerKey: "owner-B", workspaceId: "workspace" });
  release.resolve();
  await denied;
  await expect(authority.authorizeCurrentCaller(scope)).rejects.toThrow(
    "SCHEDULE_RUN_CANCEL_DENIED",
  );
  expect(f.storedCurrent).toHaveBeenCalledOnce();
});

test.each(["stored", "workspace"] as const)(
  "failed %s admission remains a denial",
  async (port) => {
    const f = fixture();
    if (port === "stored") f.storedCurrent.mockResolvedValue(false);
    else f.workspaceCurrent.mockResolvedValue(false);
    const authority = captureScheduleCancellationAuthority(f.ports);
    await expect(authority.authorizeCurrentCaller(scope)).rejects.toThrow(
      "SCHEDULE_RUN_CANCEL_DENIED",
    );
  },
);

test("a null-workspace target stays exact and never fabricates a project", async () => {
  const f = fixture();
  f.setTarget({ ownerKey: "owner-A", workspaceId: null });
  const authority = captureScheduleCancellationAuthority(f.ports);
  (await authority.authorizeCurrentCaller({ ...scope, workspaceId: null })).assertCurrent();
  expect(f.workspaceCurrent).not.toHaveBeenCalled();
});
