import { expect, test, vi } from "vitest";
import type { StreamDesktopAvailability } from "@getpaseo/protocol/whole-desktop";
import { replaceVirtualDisplay } from "./virtual-display-actions";

const mode = { width: 1920, height: 1080, refreshHz: 60 };
const physical = { id: "physical", label: "Main display", width: 1920, height: 1080 };
function status(id?: string): StreamDesktopAvailability {
  return {
    available: true,
    protocol: "native",
    reason: null,
    screens: id
      ? [physical, { id, label: "Virtual Screen", ...mode, kind: "virtual" }]
      : [physical],
    virtualDisplay: {
      state: "ready",
      modes: [mode],
      maxDisplays: 1,
      canRemove: Boolean(id),
      ...(id ? { activeScreenId: id } : {}),
    },
  };
}
function fixture() {
  const client = {
    getDesktopStatus: vi
      .fn()
      .mockResolvedValueOnce({ availability: status("old") })
      .mockResolvedValueOnce({ availability: status() })
      .mockResolvedValue({ availability: status("new") }),
    removeVirtualDesktop: vi.fn().mockResolvedValue({ result: { status: "removed" } }),
    createVirtualDesktop: vi
      .fn()
      .mockResolvedValue({ result: { status: "created", screenId: "new" } }),
  };
  return { client, screenId: "old", mode, isCurrent: () => true, onAvailabilityChange: vi.fn() };
}

test("replaces only the freshly verified owned virtual screen and returns the registered new screen", async () => {
  const input = fixture();
  expect(await replaceVirtualDisplay(input)).toEqual({ status: "created", screenId: "new" });
  expect(input.client.removeVirtualDesktop).toHaveBeenCalledExactlyOnceWith("old");
  expect(input.client.createVirtualDesktop).toHaveBeenCalledExactlyOnceWith(mode);
  expect(input.client.getDesktopStatus).toHaveBeenCalledTimes(3);
  expect(input.onAvailabilityChange.mock.calls.map(([entry]) => entry.screens[0])).toEqual([
    physical,
    physical,
    physical,
  ]);
});

test.each(["not-owned", "different-screen", "physical", "denied", "not-ready", "mode-removed"])(
  "fresh %s state denies mutation before removal",
  async (reason) => {
    const input = fixture();
    const before = status("old");
    if (reason === "not-owned") before.virtualDisplay!.canRemove = false;
    if (reason === "different-screen") before.virtualDisplay!.activeScreenId = "other";
    if (reason === "physical") before.screens![1]!.kind = undefined;
    if (reason === "denied") before.available = false;
    if (reason === "not-ready") before.virtualDisplay!.state = "setup-required";
    if (reason === "mode-removed") before.virtualDisplay!.modes = [];
    input.client.getDesktopStatus.mockReset().mockResolvedValue({ availability: before });
    expect(await replaceVirtualDisplay(input)).toMatchObject({ status: "failed" });
    expect(input.client.removeVirtualDesktop).not.toHaveBeenCalled();
    expect(input.client.createVirtualDesktop).not.toHaveBeenCalled();
  },
);

test.each(["not-ready", "another-screen", "mode-removed"])(
  "rechecks %s after removal before creating",
  async (reason) => {
    const input = fixture();
    const after = status();
    if (reason === "not-ready") after.virtualDisplay!.state = "unsupported";
    if (reason === "another-screen") after.virtualDisplay!.activeScreenId = "other";
    if (reason === "mode-removed") after.virtualDisplay!.modes = [];
    input.client.getDesktopStatus
      .mockReset()
      .mockResolvedValueOnce({ availability: status("old") })
      .mockResolvedValue({ availability: after });
    expect(await replaceVirtualDisplay(input)).toMatchObject({
      status: "failed",
      error: expect.stringContaining("previous screen was removed"),
    });
    expect(input.client.createVirtualDesktop).not.toHaveBeenCalled();
  },
);

test.each([1, 2, 3, 4, 5])(
  "a retired connection after step %s cannot continue or open a screen",
  async (step) => {
    const input = fixture();
    let checks = 0;
    input.isCurrent = () => ++checks < step;
    expect(await replaceVirtualDisplay(input)).toEqual({ status: "cancelled" });
    if (step <= 1) expect(input.client.removeVirtualDesktop).not.toHaveBeenCalled();
    if (step <= 3) expect(input.client.createVirtualDesktop).not.toHaveBeenCalled();
  },
);

test.each([
  "remove-denied",
  "remove-unknown",
  "create-denied",
  "create-unknown",
  "status-unknown",
  "wrong-kind",
])("%s retains honest recovery without a retry or guessed screen", async (failure) => {
  const input = fixture();
  if (failure === "remove-denied")
    input.client.removeVirtualDesktop.mockResolvedValue({
      result: { status: "denied", code: "STREAM_ACCESS_DENIED" },
    });
  if (failure === "remove-unknown")
    input.client.removeVirtualDesktop.mockRejectedValue(new Error("lost"));
  if (failure === "create-denied")
    input.client.createVirtualDesktop.mockResolvedValue({
      result: { status: "denied", code: "STREAM_UNAVAILABLE" },
    });
  if (failure === "create-unknown")
    input.client.createVirtualDesktop.mockRejectedValue(new Error("lost"));
  if (failure === "status-unknown")
    input.client.getDesktopStatus
      .mockReset()
      .mockResolvedValueOnce({ availability: status("old") })
      .mockResolvedValueOnce({ availability: status() })
      .mockRejectedValue(new Error("lost"));
  if (failure === "wrong-kind") {
    const next = status("new");
    next.screens![1]!.kind = undefined;
    input.client.getDesktopStatus
      .mockReset()
      .mockResolvedValueOnce({ availability: status("old") })
      .mockResolvedValueOnce({ availability: status() })
      .mockResolvedValue({ availability: next });
  }
  expect(await replaceVirtualDisplay(input)).toMatchObject({
    status: "failed",
    error: expect.stringMatching(/Refresh|refresh/),
  });
  expect(input.client.removeVirtualDesktop.mock.calls.length).toBeLessThanOrEqual(1);
  expect(input.client.createVirtualDesktop.mock.calls.length).toBeLessThanOrEqual(1);
});
