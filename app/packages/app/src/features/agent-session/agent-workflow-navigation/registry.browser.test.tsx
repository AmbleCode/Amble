import { act, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { useAgentWorkflowTarget, workflowNavigationRegistry } from "./index";

it("a message identity change cannot retarget a disclosed Undo before passive cleanup", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const scope = { serverId: "title-host", workspaceId: "title-workspace", agentId: "agent" };
  const first = vi.fn();
  const second = vi.fn();
  let oldId = "";
  let stale!: Promise<unknown>;
  function Owner({ title, open }: { title: string; open: () => void }) {
    useAgentWorkflowTarget({
      ...scope,
      kind: "undo",
      title,
      open,
      active: true,
      status: "available",
    });
    useLayoutEffect(() => {
      if (oldId) stale = workflowNavigationRegistry.open(scope, oldId, () => true);
    }, [title]);
    return null;
  }
  try {
    await act(async () => root.render(<Owner title="Undo message 1" open={first} />));
    oldId = workflowNavigationRegistry.list(scope)[0]!.targetId;
    await act(async () => root.render(<Owner title="Undo message 2" open={second} />));
    expect(await stale).toBeNull();
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
    const current = workflowNavigationRegistry.list(scope)[0]!;
    expect(current.targetId).not.toBe(oldId);
    expect(await workflowNavigationRegistry.open(scope, current.targetId, () => true)).toBe("undo");
    expect(second).toHaveBeenCalledOnce();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
