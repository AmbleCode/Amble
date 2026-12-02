import { expect, it, vi } from "vitest";
import { focusDesktopView, listDesktopFocusViews, registerDesktopFocusView } from "./index";

it("isolates host/workspace, excludes hidden or revoked viewers and forgets disposed targets", async () => {
  let available = true;
  const focus = vi.fn(() => ({ scale: 2 }));
  const off = registerDesktopFocusView({
    serverId: "h",
    workspaceId: "w",
    title: "Screen",
    available: () => available,
    focus,
  });
  try {
    const targetId = listDesktopFocusViews("h", "w")[0]!.targetId;
    expect(listDesktopFocusViews("other", "w")).toEqual([]);
    expect(listDesktopFocusViews("h", "other")).toEqual([]);
    expect(await focusDesktopView("h", "other", { targetId })).toBeNull();
    expect(await focusDesktopView("h", "w", { targetId, url: "https://example.com" })).toBeNull();
    expect(focus).not.toHaveBeenCalled();
    expect(await focusDesktopView("h", "w", { targetId })).toEqual({ scale: 2 });
    available = false;
    expect(listDesktopFocusViews("h", "w")).toEqual([]);
    expect(await focusDesktopView("h", "w", { targetId })).toBeNull();
    available = true;
    off();
    expect(await focusDesktopView("h", "w", { targetId })).toBeNull();
  } finally {
    off();
  }
});

it("suppresses late confirmation after session disposal", async () => {
  let resolve!: (value: { scale: number }) => void;
  const off = registerDesktopFocusView({
    serverId: "h",
    title: "Screen",
    available: () => true,
    focus: () =>
      new Promise((done) => {
        resolve = done;
      }),
  });
  const targetId = listDesktopFocusViews("h", "w")[0]!.targetId;
  const pending = focusDesktopView("h", "w", { targetId });
  off();
  resolve({ scale: 2 });
  expect(await pending).toBeNull();
});
