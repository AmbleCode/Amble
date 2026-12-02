import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { workflowNavigationRegistry } from "@/features/agent-session/agent-workflow-navigation";
import { useAgentPreviewDesktopTargets, type AgentPreviewDesktopTargetsInput } from "./index";

function Owner(input: AgentPreviewDesktopTargetsInput) {
  useAgentPreviewDesktopTargets(input);
  return null;
}

const scope = { serverId: "preview-host-a", workspaceId: "preview-workspace-a" };
let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  expect(workflowNavigationRegistry.list(scope)).toEqual([]);
});

function fixture(overrides: Partial<AgentPreviewDesktopTargetsInput> = {}) {
  return {
    ...scope,
    active: true,
    canOpenNativePreview: true,
    canOpenDesktop: true,
    openNativePreview: vi.fn(() => true),
    openDesktopChooser: vi.fn(() => true),
    ...overrides,
  };
}

async function render(input: AgentPreviewDesktopTargetsInput) {
  await act(async () => root.render(<Owner {...input} />));
}

describe("mounted preview and desktop workflow owners", () => {
  it("discovers mounted owners without effects and routes only the exact target", async () => {
    const input = fixture();
    await render(input);
    const targets = workflowNavigationRegistry.list(scope);
    expect(targets.map((target) => target.kind)).toEqual(["native-preview", "remote-desktop"]);
    expect(workflowNavigationRegistry.list({ ...scope, workspaceId: "other" })).toEqual([]);
    expect(workflowNavigationRegistry.list({ ...scope, serverId: "other" })).toEqual([]);
    expect(input.openNativePreview).not.toHaveBeenCalled();
    expect(input.openDesktopChooser).not.toHaveBeenCalled();
    await expect(
      workflowNavigationRegistry.open(scope, targets[0].targetId, () => true),
    ).resolves.toBe("native-preview");
    expect(input.openNativePreview).toHaveBeenCalledExactlyOnceWith();
    expect(input.openDesktopChooser).not.toHaveBeenCalled();
  });

  it("uses current owner eligibility and callback after a rerender", async () => {
    const original = fixture();
    await render(original);
    const desktop = workflowNavigationRegistry
      .list(scope)
      .find((target) => target.kind === "remote-desktop")!;
    const next = fixture({ canOpenDesktop: false });
    await render(next);
    expect(
      workflowNavigationRegistry.list(scope).find((target) => target.targetId === desktop.targetId)
        ?.status,
    ).toBe("unavailable");
    await expect(
      workflowNavigationRegistry.open(scope, desktop.targetId, () => true),
    ).resolves.toBeNull();
    expect(original.openDesktopChooser).not.toHaveBeenCalled();
    expect(next.openDesktopChooser).not.toHaveBeenCalled();
    await render({ ...next, canOpenDesktop: true });
    await expect(
      workflowNavigationRegistry.open(scope, desktop.targetId, () => true),
    ).resolves.toBe("remote-desktop");
    expect(next.openDesktopChooser).toHaveBeenCalledExactlyOnceWith();
    expect(original.openDesktopChooser).not.toHaveBeenCalled();
  });

  it("retires prior host/workspace IDs and removes inactive or disposed entries", async () => {
    const first = fixture();
    await render(first);
    const oldTargets = workflowNavigationRegistry.list(scope);
    const next = fixture({ serverId: "preview-host-b", workspaceId: "preview-workspace-b" });
    await render(next);
    expect(workflowNavigationRegistry.list(scope)).toEqual([]);
    for (const target of oldTargets)
      await expect(
        workflowNavigationRegistry.open(scope, target.targetId, () => true),
      ).resolves.toBeNull();
    expect(first.openNativePreview).not.toHaveBeenCalled();
    expect(first.openDesktopChooser).not.toHaveBeenCalled();
    const nextScope = { serverId: next.serverId, workspaceId: next.workspaceId };
    expect(workflowNavigationRegistry.list(nextScope)).toHaveLength(2);
    await render({ ...next, active: false });
    expect(workflowNavigationRegistry.list(nextScope)).toEqual([]);
    await act(async () => root.render(null));
    expect(workflowNavigationRegistry.list(nextScope)).toEqual([]);
  });

  it("does not acknowledge an asynchronous opening after original scope or authority is lost", async () => {
    let complete!: (opened: boolean) => void;
    const input = fixture({
      openNativePreview: vi.fn(
        () =>
          new Promise<boolean>((resolve) => {
            complete = resolve;
          }),
      ),
    });
    await render(input);
    const target = workflowNavigationRegistry.list(scope)[0];
    const opening = workflowNavigationRegistry.open(scope, target.targetId, () => true);
    await render({ ...input, active: false });
    complete(true);
    await expect(opening).resolves.toBeNull();
    expect(input.openNativePreview).toHaveBeenCalledTimes(1);
  });

  it("refuses before owner invocation when the transport generation is stale", async () => {
    const input = fixture();
    await render(input);
    for (const target of workflowNavigationRegistry.list(scope))
      await expect(
        workflowNavigationRegistry.open(scope, target.targetId, () => false),
      ).resolves.toBeNull();
    expect(input.openNativePreview).not.toHaveBeenCalled();
    expect(input.openDesktopChooser).not.toHaveBeenCalled();
  });
});
