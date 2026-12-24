/**
 * Settled-layout captures for the viewer app home (2026-09-29).
 *
 * These are evidence, not assertions: each case renders the real `AppLibrary` at one settled
 * width for one app count and writes a PNG. The behaviours are covered by
 * `app-library.browser.test.tsx`; this file exists so the layout can be looked at.
 *
 * The browser harness stubs `react-native-unistyles` with a single light theme, so there is
 * no dark capture here: a "dark" screenshot from this harness would be the light theme with
 * a filter over it, which is not evidence of the dark theme.
 */
import React, { act } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { page } from "vitest/browser";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AppLibrary } from "./app-library";
import { OpeningOverlay } from "./opening-overlay";
import { SharedWithYouSection } from "./shared-with-you";
import { useAppLibraryPins, useAppLibraryRecents } from "./app-library-pins";
import type { ClientPreviewBridge } from "./contracts";

// The stubbed Unistyles runtime has no breakpoints, so the app's own compact rule (< md,
// 720px) is supplied here. The column count still comes from the measured container.
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  isCompactBreakpoint: (breakpoint?: string) => breakpoint === "xs" || breakpoint === "sm",
  useIsCompactFormFactor: () => window.innerWidth < 720,
}));
vi.mock("expo-router", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useFocusEffect: (effect: () => () => void) => {
    React.useEffect(effect, [effect]);
  },
}));
vi.mock("./platform", () => ({
  getClientPreviewBridge: () =>
    ({
      connections: async () => [
        { connectionId: "shared-1", label: "Stockroom" },
        { connectionId: "shared-2", label: "Field Notes — coastal survey" },
        { connectionId: "shared-3", label: "Daybook" },
        { connectionId: "shared-4", label: "Harbour Charts" },
        { connectionId: "shared-5", label: "Tide Tables" },
        { connectionId: "shared-6", label: "Night Ferry" },
      ],
    }) as unknown as ClientPreviewBridge,
}));

const overlaySurface = StyleSheet.create({
  surface: { width: "100%", height: 520, position: "relative" },
}).surface;

const OUT = "../../../../../../../output/viewer-app-home-20260929";
const WIDTHS = [320, 390, 1024, 1440];
const COUNTS = [0, 1, 5, 12, 30];

interface SavedApp {
  connectionId: string;
  label: string;
}

const APP_NAMES = [
  "Stockroom",
  "Field Notes — coastal survey team workspace",
  "Daybook",
  "Harbour Charts",
  "Tide Tables",
  "Night Ferry",
  "Quay Ledger",
  "Signal Bench",
  "Rope Notes",
  "Pilot Log",
  "Breakwater",
  "Anchor Chain",
];

function apps(count: number): SavedApp[] {
  return Array.from({ length: count }, (_, index) => ({
    connectionId: `app-${index}`,
    label: APP_NAMES[index % APP_NAMES.length] ?? `App ${index}`,
  }));
}

/** Capture-fixture styles, hoisted so each render passes the same style identity. */
const slot = StyleSheet.create({
  host: { padding: 16, backgroundColor: "transparent" },
  library: { width: "100%", maxWidth: 1080, gap: 24, padding: 16 },
  launcher: { width: "100%", gap: 16, padding: 20, backgroundColor: "#fafafa" },
  tileRow: { flexDirection: "row", gap: 12 },
  tileColumn: { flex: 1, alignItems: "center", gap: 8 },
  tile: {
    width: 64,
    height: 64,
    borderRadius: 16,
    backgroundColor: "#6a70b8",
    alignItems: "center",
    justifyContent: "center",
  },
  rule: { height: 1, backgroundColor: "#e4e4e7" },
  title: { fontSize: 22, fontWeight: "500", color: "#111111" },
  sectionTitle: { fontSize: 16, fontWeight: "500", color: "#111111" },
  caption: { fontSize: 14, color: "#71717a" },
  tileInitial: { color: "#ffffff", fontSize: 32 },
  tileName: { color: "#111111", fontSize: 14, textAlign: "center" },
});

let host: HTMLDivElement;
let reactRoot: Root;

/**
 * The mount box is given the viewport width explicitly. The browser harness lays `body` out as
 * a flex container, so an unconstrained block div becomes a content-sized flex item; the library
 * would then centre inside a content-width box and every capture would look left-aligned.
 */
function mount(node: React.ReactNode, viewportWidth: number) {
  host = document.createElement("div");
  Object.assign(host.style, {
    width: `${viewportWidth}px`,
    padding: "16px",
    boxSizing: "border-box",
    background: "transparent",
    fontFamily: "sans-serif",
  });
  document.body.append(host);
  reactRoot = createRegistriesRoot(host);
  act(() => reactRoot.render(node));
  return host;
}

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  useAppLibraryPins.setState({ pinnedConnectionIds: [] });
  useAppLibraryRecents.setState({ lastOpenedAt: {} });
});

afterEach(() => {
  act(() => reactRoot.unmount());
  host.remove();
});

test.each(COUNTS)("captures the settled library with %i apps at every width", async (count) => {
  for (const width of WIDTHS) {
    await page.viewport(width, 1000);
    const container = mount(
      <AppLibrary
        connections={apps(count)}
        busy={false}
        error={null}
        onOpen={vi.fn()}
        onRefresh={vi.fn()}
        onManage={vi.fn()}
      />,
      width,
    );
    // One settle pass so the measured width has produced its column count.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    await page.screenshot({
      path: `${OUT}/library-${count}-apps-${width}px.png`,
      element: container,
    });
    act(() => reactRoot.unmount());
    container.remove();
  }
  expect(COUNTS).toContain(count);
});

test("captures the opening overlay that covers the host screen while an app opens", async () => {
  for (const width of [390, 1024]) {
    await page.viewport(width, 1000);
    // A real host surface: a positioned box with room to cover, which is what the viewer
    // renders the overlay into. An auto-height parent would collapse an absolutely
    // positioned overlay to nothing, and the capture would show the surface behind it.
    const container = mount(
      <View style={overlaySurface}>
        <Text style={slot.sectionTitle}>Your apps</Text>
        <Text style={slot.caption}>12 apps shared with you</Text>
        <OpeningOverlay connectionId="app-signal-bench" label="Signal Bench" onCancel={vi.fn()} />
      </View>,
      width,
    );

    const overlay = container.querySelector<HTMLElement>('[data-testid="app-opening-overlay"]')!;
    const cancel = container.querySelector<HTMLElement>(
      '[data-testid="app-opening-overlay-cancel"]',
    );
    const status = container.querySelector<HTMLElement>(
      '[data-testid="app-opening-overlay-status"]',
    );
    const view = container.ownerDocument.defaultView!;

    // The cover has to be on screen before a capture means anything: it must have height, be
    // opaque, and show the status line and the way out.
    await expect
      .poll(
        () => ({
          height: Math.round(overlay.getBoundingClientRect().height),
          opacity: Number(view.getComputedStyle(overlay).opacity),
          status: status?.textContent ?? "",
          cancel: Boolean(cancel && cancel.getBoundingClientRect().height > 0),
        }),
        { timeout: 4000, interval: 80 },
      )
      .toEqual({
        height: 520,
        opacity: 1,
        status: "Opening\u2026",
        cancel: true,
      });

    await page.screenshot({
      path: `${OUT}/opening-overlay-${width}px.png`,
      element: container,
    });
    act(() => reactRoot.unmount());
    container.remove();
  }
});
test("captures the shared-with-you section in a library-shaped slot", async () => {
  for (const width of [390, 1024]) {
    await page.viewport(width, 1000);
    const container = mount(
      <View style={slot.library}>
        <Text style={slot.title}>Your projects</Text>
        <View style={slot.rule} />
        <SharedWithYouSection />
        <View style={slot.rule} />
        <Text style={slot.sectionTitle}>Set up</Text>
      </View>,
      width,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    await page.screenshot({
      path: `${OUT}/shared-with-you-library-${width}px.png`,
      element: container,
    });
    act(() => reactRoot.unmount());
    container.remove();
  }
});

test("captures the shared-with-you section in a launcher-shaped slot", async () => {
  for (const width of [390, 1024]) {
    await page.viewport(width, 1000);
    const container = mount(
      <View style={slot.launcher}>
        <Text style={slot.sectionTitle}>Your projects</Text>
        <View style={slot.tileRow}>
          {["Amble", "Concierge Planner"].map((name) => (
            <View key={name} style={slot.tileColumn}>
              <View style={slot.tile}>
                <Text style={slot.tileInitial}>{name.slice(0, 1)}</Text>
              </View>
              <Text style={slot.tileName}>{name}</Text>
            </View>
          ))}
        </View>
        <SharedWithYouSection />
      </View>,
      width,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    await page.screenshot({
      path: `${OUT}/shared-with-you-launcher-${width}px.png`,
      element: container,
    });
    act(() => reactRoot.unmount());
    container.remove();
  }
});
