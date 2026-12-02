import { describe, expect, it, vi } from "vitest";
import {
  confirmSidebarUpdateInstall,
  resolveSidebarUpdateButtonState,
  type SidebarUpdateButtonInput,
} from "./sidebar-update-button-state";

function input(overrides: Partial<SidebarUpdateButtonInput> = {}): SidebarUpdateButtonInput {
  return {
    isDesktopApp: true,
    status: "available",
    isInstalling: false,
    ...overrides,
  };
}

describe("resolveSidebarUpdateButtonState", () => {
  it("stays hidden when not running as a desktop app", () => {
    for (const status of [
      "idle",
      "checking",
      "pending",
      "up-to-date",
      "available",
      "installing",
      "installed",
      "error",
    ] as const) {
      expect(resolveSidebarUpdateButtonState(input({ isDesktopApp: false, status }))).toEqual({
        visible: false,
        mode: null,
        loading: false,
        disabled: false,
      });
    }
  });

  it("stays hidden for idle, checking, and up-to-date", () => {
    for (const status of ["idle", "checking", "up-to-date"] as const) {
      expect(resolveSidebarUpdateButtonState(input({ status }))).toEqual({
        visible: false,
        mode: null,
        loading: false,
        disabled: false,
      });
    }
  });

  it("shows a pressable button while an update is downloading", () => {
    expect(resolveSidebarUpdateButtonState(input({ status: "pending" }))).toEqual({
      visible: true,
      mode: "downloading",
      loading: false,
      disabled: false,
    });
  });

  it("shows a pressable button when an update is ready to install", () => {
    expect(resolveSidebarUpdateButtonState(input({ status: "available" }))).toEqual({
      visible: true,
      mode: "ready",
      loading: false,
      disabled: false,
    });
  });

  it("shows a disabled loading button while installing", () => {
    expect(
      resolveSidebarUpdateButtonState(input({ status: "installing", isInstalling: true })),
    ).toEqual({
      visible: true,
      mode: "installing",
      loading: true,
      disabled: true,
    });
  });

  it("treats the installing flag as installing even when the status lags behind", () => {
    expect(
      resolveSidebarUpdateButtonState(input({ status: "available", isInstalling: true })),
    ).toEqual({
      visible: true,
      mode: "installing",
      loading: true,
      disabled: true,
    });
  });

  it("shows a disabled button once installed while the restart lands", () => {
    expect(resolveSidebarUpdateButtonState(input({ status: "installed" }))).toEqual({
      visible: true,
      mode: "installed",
      loading: false,
      disabled: true,
    });
  });

  it("shows a pressable button on error so the user can retry", () => {
    expect(resolveSidebarUpdateButtonState(input({ status: "error" }))).toEqual({
      visible: true,
      mode: "error",
      loading: false,
      disabled: false,
    });
  });
});

describe("sidebar update user-initiated behavior", () => {
  it("installs only through the explicit confirm action", async () => {
    const installUpdate = vi.fn().mockResolvedValue({ installed: true });

    await confirmSidebarUpdateInstall(installUpdate);

    expect(installUpdate).toHaveBeenCalledTimes(1);
  });
});
