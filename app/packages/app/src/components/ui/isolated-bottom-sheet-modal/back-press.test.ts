import { afterEach, expect, test, vi } from "vitest";
import { createBottomSheetVisibilityTracker } from "./visibility-tracker";

const fixture = vi.hoisted(() => ({
  platform: "android",
  failRegistration: false,
  listeners: [] as { callback: () => boolean; active: boolean; remove: ReturnType<typeof vi.fn> }[],
}));

vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return fixture.platform;
    },
  },
  BackHandler: {
    addEventListener: (_name: string, callback: () => boolean) => {
      if (fixture.failRegistration) throw new Error("registration failed");
      const listener = { callback, active: true, remove: vi.fn() };
      listener.remove.mockImplementation(() => {
        listener.active = false;
      });
      fixture.listeners.push(listener);
      return { remove: listener.remove };
    },
  },
}));

import { hasPresentedSheetBackHandler, systemBackPress } from "./back-press";

const releases: (() => void)[] = [];
const trackers: ReturnType<typeof createBottomSheetVisibilityTracker>[] = [];

afterEach(() => {
  for (const tracker of trackers.splice(0)) tracker.dispose();
  for (const release of releases.splice(0)) release();
  fixture.platform = "android";
  fixture.failRegistration = false;
  expect(hasPresentedSheetBackHandler()).toBe(false);
  fixture.listeners.length = 0;
});

function subscribe(onBackPress: () => boolean = () => true) {
  const release = systemBackPress.subscribe(onBackPress);
  releases.push(release);
  return release;
}

function hardwareBack(): boolean {
  for (const listener of fixture.listeners.toReversed()) {
    if (listener.active && listener.callback()) return true;
  }
  return false;
}

function createSheet() {
  const present = vi.fn();
  const dismiss = vi.fn();
  const tracker = createBottomSheetVisibilityTracker({
    onClose: vi.fn(),
    backPress: systemBackPress,
  });
  trackers.push(tracker);
  tracker.attachController({ present, dismiss });
  return { tracker, present, dismiss };
}

test("ownership follows the existing sheet subscription and idempotent removal", () => {
  expect(hasPresentedSheetBackHandler()).toBe(false);
  const release = subscribe();
  expect(hasPresentedSheetBackHandler()).toBe(true);
  release();
  release();
  expect(hasPresentedSheetBackHandler()).toBe(false);
  expect(fixture.listeners[0].remove).toHaveBeenCalledOnce();
});

test.each(["ios", "web"])("does not register or claim sheet Back on %s", (platform) => {
  fixture.platform = platform;
  const release = subscribe();
  expect(fixture.listeners).toEqual([]);
  expect(hasPresentedSheetBackHandler()).toBe(false);
  release();
  release();
});

test("a failed native registration leaves no presented-sheet ownership", () => {
  fixture.failRegistration = true;
  expect(() => subscribe()).toThrow("registration failed");
  expect(hasPresentedSheetBackHandler()).toBe(false);
});

test("retired native callbacks yield without invoking the sheet controller", () => {
  const onBack = vi.fn(() => true);
  const release = subscribe(onBack);
  const retired = fixture.listeners[0].callback;
  expect(retired()).toBe(true);
  expect(onBack).toHaveBeenCalledOnce();
  release();
  expect(retired()).toBe(false);
  expect(onBack).toHaveBeenCalledOnce();
});

test("removing one stacked subscription retains the other owner's claim", () => {
  const lower = subscribe();
  const upper = subscribe();
  upper();
  upper();
  expect(hasPresentedSheetBackHandler()).toBe(true);
  expect(hardwareBack()).toBe(true);
  lower();
  expect(hasPresentedSheetBackHandler()).toBe(false);
});

test("the real visibility tracker claims only a presented sheet with a controller", () => {
  const sheet = createSheet();
  sheet.tracker.syncDesired({ visible: true });
  expect(sheet.present).toHaveBeenCalledOnce();
  expect(hasPresentedSheetBackHandler()).toBe(false);
  sheet.tracker.handleSheetIndexChange(0);
  expect(hasPresentedSheetBackHandler()).toBe(true);
  const retired = fixture.listeners.at(-1)!.callback;
  sheet.tracker.attachController(null);
  expect(hasPresentedSheetBackHandler()).toBe(false);
  expect(retired()).toBe(false);
  sheet.tracker.attachController({ present: sheet.present, dismiss: sheet.dismiss });
  expect(hasPresentedSheetBackHandler()).toBe(true);
});

test("hidden or disabled sheet transitions release the existing Back owner", () => {
  const sheet = createSheet();
  sheet.tracker.syncDesired({ visible: true });
  sheet.tracker.handleSheetIndexChange(0);
  sheet.tracker.syncDesired({ visible: false });
  expect(hasPresentedSheetBackHandler()).toBe(false);
  sheet.tracker.handleSheetDismiss();
  sheet.tracker.syncDesired({ visible: true });
  sheet.tracker.handleSheetIndexChange(0);
  expect(hasPresentedSheetBackHandler()).toBe(true);
  sheet.tracker.syncDesired({ visible: true, isEnabled: false });
  expect(hasPresentedSheetBackHandler()).toBe(false);
});

test("real stacked trackers keep newest-first dismissal and dispose independently", () => {
  const lower = createSheet();
  lower.tracker.syncDesired({ visible: true });
  lower.tracker.handleSheetIndexChange(0);
  const upper = createSheet();
  upper.tracker.syncDesired({ visible: true });
  upper.tracker.handleSheetIndexChange(0);
  expect(hardwareBack()).toBe(true);
  expect(upper.dismiss).toHaveBeenCalledOnce();
  expect(lower.dismiss).not.toHaveBeenCalled();
  expect(hasPresentedSheetBackHandler()).toBe(true);
  upper.tracker.dispose();
  expect(hasPresentedSheetBackHandler()).toBe(true);
  expect(hardwareBack()).toBe(true);
  expect(lower.dismiss).toHaveBeenCalledOnce();
  expect(hasPresentedSheetBackHandler()).toBe(false);
  lower.tracker.dispose();
  lower.tracker.dispose();
  expect(hasPresentedSheetBackHandler()).toBe(false);
});

test("disposing the last real tracker fences its queued callback and releases ownership", () => {
  const sheet = createSheet();
  sheet.tracker.syncDesired({ visible: true });
  sheet.tracker.handleSheetIndexChange(0);
  const retired = fixture.listeners.at(-1)!.callback;
  sheet.tracker.dispose();
  sheet.tracker.dispose();
  expect(hasPresentedSheetBackHandler()).toBe(false);
  expect(retired()).toBe(false);
  expect(sheet.dismiss).toHaveBeenCalledOnce();
});
