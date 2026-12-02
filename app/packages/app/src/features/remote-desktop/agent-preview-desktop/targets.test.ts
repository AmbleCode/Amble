import { describe, expect, it, vi } from "vitest";
import {
  buildAgentDesktopChooserRoute,
  createAgentPreviewDesktopTargets,
  type AgentPreviewDesktopTargetsInput,
} from "./targets";

function fixture(overrides: Partial<AgentPreviewDesktopTargetsInput> = {}) {
  return {
    serverId: "host-a",
    workspaceId: "workspace-a",
    active: true,
    canOpenNativePreview: true,
    canOpenDesktop: true,
    openNativePreview: vi.fn(() => true),
    openDesktopChooser: vi.fn(() => true),
    ...overrides,
  };
}

describe("agent preview and desktop owner entries", () => {
  it("discloses native and desktop entries without opening, starting or selecting anything", () => {
    const input = fixture();
    const targets = createAgentPreviewDesktopTargets(input);
    expect(targets.map(({ kind, status }) => ({ kind, status }))).toEqual([
      { kind: "native-preview", status: "available" },
      { kind: "remote-desktop", status: "available" },
    ]);
    expect(input.openNativePreview).not.toHaveBeenCalled();
    expect(input.openDesktopChooser).not.toHaveBeenCalled();
  });

  it("invokes only the exact native owner with no launch, source or control arguments", () => {
    const input = fixture();
    const [nativePreview] = createAgentPreviewDesktopTargets(input);
    expect(nativePreview.open()).toBe(true);
    expect(input.openNativePreview).toHaveBeenCalledExactlyOnceWith();
    expect(input.openDesktopChooser).not.toHaveBeenCalled();
  });

  it("opens a host-only chooser even when a saved stream intent exists elsewhere", () => {
    const route = buildAgentDesktopChooserRoute("host-a");
    expect(route).toEqual({ pathname: "/remote-desktop", params: { serverId: "host-a" } });
    const navigate = vi.fn();
    const input = fixture({ openDesktopChooser: () => navigate(route) });
    const [, desktop] = createAgentPreviewDesktopTargets(input);
    desktop.open();
    expect(navigate).toHaveBeenCalledExactlyOnceWith(route);
    expect(input.openNativePreview).not.toHaveBeenCalled();
  });

  it.each([{ active: false }, { serverId: " \t " }, { workspaceId: "" }])(
    "refuses stale, inactive or missing scope before invoking either owner: %j",
    (scope) => {
      const input = fixture(scope);
      for (const target of createAgentPreviewDesktopTargets(input)) {
        expect(target.active).toBe(false);
        expect(target.open()).toBe(false);
      }
      expect(input.openNativePreview).not.toHaveBeenCalled();
      expect(input.openDesktopChooser).not.toHaveBeenCalled();
    },
  );

  it("keeps native eligibility separate from whole-desktop eligibility", () => {
    const input = fixture({ canOpenDesktop: false });
    const [nativePreview, desktop] = createAgentPreviewDesktopTargets(input);
    expect(nativePreview.status).toBe("available");
    expect(desktop.status).toBe("unavailable");
    expect(desktop.open()).toBe(false);
    expect(input.openDesktopChooser).not.toHaveBeenCalled();
  });

  it("refuses a missing native project/owner without hiding eligible desktop entry", () => {
    const input = fixture({ canOpenNativePreview: false });
    const [nativePreview, desktop] = createAgentPreviewDesktopTargets(input);
    expect(nativePreview.status).toBe("unavailable");
    expect(nativePreview.open()).toBe(false);
    expect(desktop.status).toBe("available");
    expect(input.openNativePreview).not.toHaveBeenCalled();
  });

  it("preserves the existing owner's refusal and does not retry a lost asynchronous result", async () => {
    const input = fixture({ openNativePreview: vi.fn(() => false) });
    expect(createAgentPreviewDesktopTargets(input)[0].open()).toBe(false);
    expect(input.openNativePreview).toHaveBeenCalledTimes(1);
    const failed = fixture({
      openDesktopChooser: vi.fn().mockRejectedValue(new Error("unavailable")),
    });
    await expect(createAgentPreviewDesktopTargets(failed)[1].open()).rejects.toThrow("unavailable");
    expect(failed.openDesktopChooser).toHaveBeenCalledTimes(1);
  });

  it("does not produce a desktop route without an exact selected host", () => {
    expect(buildAgentDesktopChooserRoute(" \t ")).toBeNull();
  });
});
