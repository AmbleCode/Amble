import { describe, expect, it, vi } from "vitest";
import { createWorkflowNavigationRegistry } from "./registry";
import { createWorkflowNavigationHandler } from "./handler";
import type { BrowserAutomationCommand } from "@getpaseo/protocol/browser-automation/rpc-schemas";

const scope = { serverId: "h", workspaceId: "w", agentId: "a" };
describe("exact workflow owners", () => {
  it("discovers without effects and rechecks host/workspace/agent/status/disposal", async () => {
    const registry = createWorkflowNavigationRegistry("test");
    let available = true;
    const open = vi.fn();
    const off = registry.register({
      ...scope,
      kind: "undo",
      title: "Undo message",
      current: () => ({ active: true, status: available ? "available" : "unavailable" }),
      open,
    });
    const targetId = registry.list(scope)[0]!.targetId;
    expect(open).not.toHaveBeenCalled();
    for (const foreign of [
      { ...scope, serverId: "other" },
      { ...scope, workspaceId: "other" },
      { ...scope, agentId: "other" },
    ]) {
      expect(registry.list(foreign)).toEqual([]);
      expect(await registry.open(foreign, targetId, () => true)).toBeNull();
    }
    available = false;
    expect(registry.list(scope)[0]?.status).toBe("unavailable");
    expect(await registry.open(scope, targetId, () => true)).toBeNull();
    available = true;
    expect(await registry.open(scope, targetId, () => true)).toBe("undo");
    expect(open).toHaveBeenCalledTimes(1);
    off();
    expect(await registry.open(scope, targetId, () => true)).toBeNull();
  });
  it("requires disclosure by this caller and retires connection authority", async () => {
    const registry = createWorkflowNavigationRegistry("test");
    const open = vi.fn();
    registry.register({
      ...scope,
      kind: "publish",
      title: "Publish",
      current: () => ({ active: true, status: "available" }),
      open,
    });
    const id = registry.list(scope)[0]!.targetId;
    let current = true;
    const handler = createWorkflowNavigationHandler({
      serverId: "h",
      registry,
      current: () => current,
    });
    const request = (command: BrowserAutomationCommand, agentId = "a") =>
      handler({
        type: "browser.automation.execute.request",
        requestId: "r",
        workspaceId: "w",
        agentId,
        command,
      });
    expect((await request({ command: "open_workflow", args: { targetId: id } })).ok).toBe(false);
    expect((await request({ command: "list_workflow_targets", args: {} })).ok).toBe(true);
    expect((await request({ command: "open_workflow", args: { targetId: id } }, "other")).ok).toBe(
      false,
    );
    expect((await request({ command: "open_workflow", args: { targetId: id } })).ok).toBe(true);
    current = false;
    expect((await request({ command: "open_workflow", args: { targetId: id } })).ok).toBe(false);
    expect(open).toHaveBeenCalledTimes(1);
  });
  it("suppresses late async confirmation after disposal", async () => {
    const registry = createWorkflowNavigationRegistry("test");
    let finish!: () => void;
    const off = registry.register({
      ...scope,
      kind: "native-preview",
      title: "Native preview",
      current: () => ({ active: true, status: "available" }),
      open: () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    });
    const pending = registry.open(scope, registry.list(scope)[0]!.targetId, () => true);
    off();
    finish();
    expect(await pending).toBeNull();
  });
  it("never opens a file-download target and reports stale delivery as unknown", async () => {
    const registry = createWorkflowNavigationRegistry("test");
    let current = true;
    const requestDownload = vi.fn(async ({ requestId }: { requestId: string }) => {
      current = false;
      return { requestId, status: "requested" as const };
    });
    registry.registerDownload({
      ...scope,
      title: "Download file",
      current: () => ({ active: true, status: "available" }),
      requestDownload,
    });
    const targetId = registry.list(scope)[0]!.targetId;
    expect(await registry.open(scope, targetId, () => true)).toBeNull();
    expect(requestDownload).not.toHaveBeenCalled();
    expect(
      await registry.requestDownload(
        scope,
        targetId,
        { requestId: "dedupe", path: "file.txt" },
        () => current,
      ),
    ).toEqual({ requestId: "dedupe", status: "unknown", code: "workflow_download_stale" });
  });
});
