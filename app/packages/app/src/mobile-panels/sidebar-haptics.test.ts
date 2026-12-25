/** @vitest-environment jsdom */
import { cleanup, renderHook } from "@testing-library/react";
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePanelStore } from "@/stores/panel-store";
import { useSidebarHaptics } from "./sidebar-haptics";

const layout = vi.hoisted(() => ({ compact: false }));
vi.mock("@/constants/layout", () => ({ useIsCompactFormFactor: () => layout.compact }));
vi.mock("expo-haptics", () => ({
  impactAsync: vi.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: "light" },
}));
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));

const panels = () => usePanelStore.getState();
const phone = () => {
  layout.compact = true;
};
const ticks = () => vi.mocked(Haptics.impactAsync).mock.calls.length;

describe("useSidebarHaptics", () => {
  beforeEach(() => {
    Platform.OS = "ios";
    layout.compact = false;
    panels().showMobileAgent();
    vi.clearAllMocks();
  });

  // Without this, earlier tests' hooks stay subscribed to the store and tick too.
  afterEach(cleanup);

  it("ticks once per open and once per close", () => {
    phone();
    renderHook(() => useSidebarHaptics(true));
    expect(ticks()).toBe(0);
    panels().showMobileAgentList();
    panels().showMobileAgentList();
    expect(ticks()).toBe(1);
    panels().showMobileAgent();
    panels().showMobileAgent();
    expect(ticks()).toBe(2);
    expect(Haptics.impactAsync).toHaveBeenLastCalledWith("light");
  });

  it("ignores the file explorer", () => {
    phone();
    renderHook(() => useSidebarHaptics(true));
    panels().showMobileFileExplorer();
    panels().showMobileAgent();
    expect(ticks()).toBe(0);
  });

  it("stays silent when a layout change drops the sidebar", () => {
    phone();
    panels().showMobileAgentList();
    const { rerender } = renderHook(() => useSidebarHaptics(true));
    layout.compact = false;
    rerender();
    panels().reconcileOverlayTarget({
      allowLeading: false,
      allowTrailing: false,
      invalidateLeadingGesture: true,
    });
    expect(panels().mobilePanel.target).toBe("agent");
    expect(ticks()).toBe(0);
  });

  it("stays silent on a wide overlay sidebar", () => {
    layout.compact = false;
    renderHook(() => useSidebarHaptics(true));
    panels().showMobileAgentList();
    panels().showMobileAgent();
    expect(ticks()).toBe(0);
  });

  it.each([
    ["the setting is off", false, "ios"],
    ["the platform is web", true, "web"],
    ["the platform is Android", true, "android"],
  ] as const)("does nothing when %s", (_name, enabled, os) => {
    Platform.OS = os;
    phone();
    renderHook(() => useSidebarHaptics(enabled));
    panels().showMobileAgentList();
    expect(ticks()).toBe(0);
  });
});
