import { describe, expect, it, vi } from "vitest";
import { ManagerSnapshotSchema, type ManagerResult } from "@getpaseo/protocol/manager";
import { openManagerView, type ManagerAccess, type ManagerClientPort } from "./state";
import { managerFixture } from "./fixtures.test-support";

function setup() {
  const snapshot = managerFixture();
  const manager = vi.fn<ManagerClientPort["manager"]>(async () => ({ ok: true, snapshot }));
  let access: ManagerAccess = {
    client: { manager },
    allowed: true,
    online: true,
    identity: "connection-1",
  };
  const view = openManagerView({
    scope: snapshot.manager.scope,
    readAccess: () => access,
    newRequestId: () => "stable-approval-id",
  });
  return {
    snapshot,
    manager,
    view,
    change: (next: Partial<ManagerAccess>) => {
      access = { ...access, ...next };
      view.observeAccess();
    },
  };
}
describe("Manager view", () => {
  it("retires a hidden resolve and resumes without a stuck pending request", async () => {
    const { view, manager, snapshot } = setup();
    let finish!: (result: ManagerResult) => void;
    manager.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = view.refresh();
    view.close();
    view.activate();
    await view.refresh();
    finish({ ok: true, snapshot });
    await pending;
    expect(manager).toHaveBeenCalledTimes(2);
    expect(view.getState().snapshot?.manager.id).toBe("manager");
    expect(view.getState().pending).toBeNull();
  });
  it("pauses hidden view requests and drops its late resolve until reactivated", async () => {
    const { view, manager, snapshot } = setup();
    let finish!: (result: ManagerResult) => void;
    manager.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = view.refresh();
    view.setActive(false);
    finish({ ok: true, snapshot });
    await pending;
    await view.refresh();
    expect(view.getState().snapshot).toBeNull();
    expect(manager).toHaveBeenCalledTimes(1);
    view.setActive(true);
    await view.refresh();
    expect(manager).toHaveBeenCalledTimes(2);
    expect(view.getState().snapshot?.manager.id).toBe("manager");
  });
  it("constructs without resolving or dispatching and approves the displayed exact revision", async () => {
    const { view, manager, snapshot } = setup();
    expect(manager).not.toHaveBeenCalled();
    await view.refresh();
    await view.approve(snapshot.tasks[0]);
    expect(manager).toHaveBeenLastCalledWith(
      {
        action: "approve",
        taskId: "task",
        expectedRevision: 2,
        proposalRevision: 1,
        proposalDigest: "a".repeat(64),
      },
      "stable-approval-id",
    );
  });
  it("retains approval identity after an uncertain response without claiming success", async () => {
    const { view, manager, snapshot } = setup();
    await view.refresh();
    manager.mockResolvedValue({
      ok: false,
      code: "MANAGER_EXECUTION_UNCERTAIN",
      message: "",
      uncertain: true,
    });
    await view.approve(snapshot.tasks[0]);
    await view.approve(snapshot.tasks[0]);
    expect(manager.mock.calls.slice(-2).map((call) => call[1])).toEqual([
      "stable-approval-id",
      "stable-approval-id",
    ]);
    expect(view.getState().uncertain).toBe(true);
    expect(view.getState().snapshot?.tasks[0].state).toBe("awaiting_approval");
  });
  it("rejects stale proposal approval before transport", async () => {
    const { view, manager, snapshot } = setup();
    await view.refresh();
    expect(await view.approve({ ...snapshot.tasks[0], revision: 1 })).toBe(false);
    expect(manager).toHaveBeenCalledTimes(1);
  });
  it("blocks target-side delegated approval while retaining the existing cancel request", async () => {
    const { view, manager, snapshot } = setup();
    const delegated = ManagerSnapshotSchema.parse({
      ...snapshot,
      tasks: snapshot.tasks.map((task) => ({
        ...task,
        delegated: {
          sourceHostId: "source-host",
          sourceTaskId: "source-task",
          sourceManagerId: "source-manager",
          proposalRevision: task.proposal.revision,
          proposalDigest: task.proposal.digest,
        },
      })),
    });
    manager.mockResolvedValue({ ok: true, snapshot: delegated });
    await view.refresh();
    expect(await view.approve(delegated.tasks[0])).toBe(false);
    expect(await view.approve(snapshot.tasks[0])).toBe(false);
    expect(manager).toHaveBeenCalledTimes(1);
    await view.cancel(delegated.tasks[0]);
    expect(manager).toHaveBeenLastCalledWith(
      { action: "cancel", taskId: "task", expectedRevision: 2 },
      "stable-approval-id",
    );
  });
  it("drops pending responses and old snapshots on connection identity change", async () => {
    const { view, manager, snapshot, change } = setup();
    let finish!: (result: ManagerResult) => void;
    manager.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = view.refresh();
    change({ identity: "connection-2" });
    finish({ ok: true, snapshot });
    await pending;
    expect(view.getState().snapshot).toBeNull();
  });
  it("clears denied data and blocks every incoming action without workspace authority", async () => {
    const { view, manager, snapshot, change } = setup();
    await view.refresh();
    change({ allowed: false });
    expect(view.getState().status).toBe("denied");
    expect(view.getState().snapshot).toBeNull();
    await view.cancel(snapshot.tasks[0]);
    expect(manager).toHaveBeenCalledTimes(1);
  });
  it("keeps same-connection offline context, disables commands and never completes a task locally", async () => {
    const { view, manager, snapshot, change } = setup();
    await view.refresh();
    change({ online: false });
    await view.cancel(snapshot.tasks[0]);
    expect(view.getState().snapshot?.tasks[0].state).toBe("awaiting_approval");
    expect(manager).toHaveBeenCalledTimes(1);
  });
});
