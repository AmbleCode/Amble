import { createRegistriesRoot } from "@/core-actions/testing";
import React, { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { AppState, BackHandler, Platform } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import type { StreamSignal } from "@getpaseo/protocol/remote-desktop";
import { STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS } from "@getpaseo/protocol/whole-desktop";
import { useRemoteViewingStatus } from "@/features/remote-desktop/remote-app";
import { useDesktopQualityPreferences } from "./quality-preferences";
import { useKeyBarPreference } from "./keyboard-tools/key-bar-preference";
import { DesktopViewer } from "./viewer.native";

const SAFE_AREA_INSETS = { top: 59, right: 0, bottom: 34, left: 0 };

// The pane toolbar imports the dropdown menu back, so loading the original menu below would
// wait on itself. Sheet headers draw their buttons with it, so those stay real buttons.
// The voice microphone has its own tests; it needs the app's settings and query providers.
vi.mock("@/features/remote-desktop/agent-voice", () => ({
  AgentVoiceOverlay: () => null,
  AgentVoiceSettingRow: () => null,
  useViewerAgentContext: () => null,
}));
vi.mock("@/components/ui/pane-content-toolbar", async () => {
  const ReactModule = await import("react");
  return {
    PaneContentToolbar: () => null,
    ToolbarControls: () => null,
    ToolbarButton: (props: {
      children?: React.ReactNode;
      label: string;
      disabled?: boolean;
      onPress?: () => void;
      testID?: string;
    }) =>
      ReactModule.createElement(
        "button",
        {
          type: "button",
          "aria-label": props.label,
          disabled: props.disabled,
          onClick: props.onPress,
          "data-testid": props.testID,
        },
        props.children,
      ),
    paneContentToolbarIconSize: () => 16,
    paneContentToolbarTrailingPadding: () => 0,
    paneContentToolbarIconButtonStyle: () => null,
  };
});
// The Stop button's insets are measured from the drawn glyph.
vi.mock("lucide-react-native/icons/monitor-x", async () => ({
  default: (await import("lucide-react")).MonitorX,
}));
vi.mock("react-native-svg", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  Svg: (props: Record<string, unknown>) => React.createElement("svg", props),
  Path: (props: Record<string, unknown>) => React.createElement("path", props),
  Rect: (props: Record<string, unknown>) => React.createElement("rect", props),
}));
const themeState = vi.hoisted(() => ({ dark: true, uiBaseFontSize: 14 }));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme, FONT_SIZE } = await import("@/styles/theme");
  const current = () => {
    const theme = themeState.dark ? darkTheme : lightTheme;
    const ratio = themeState.uiBaseFontSize / FONT_SIZE.base;
    const fontSize = { ...theme.fontSize };
    for (const step of ["sm", "base", "lg", "xl", "2xl", "3xl", "4xl"] as const)
      fontSize[step] = Math.round(FONT_SIZE[step] * ratio);
    return { ...theme, fontSize };
  };
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: unknown) =>
        typeof styles === "function"
          ? new Proxy({}, { get: (_target, key) => styles(current())[key] })
          : styles,
    },
    withUnistyles: (Component: React.ElementType) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (theme: unknown) => object } & Record<string, unknown>) {
        return React.createElement(Component, { ...props, ...uniProps?.(current()) });
      },
  };
});
vi.mock("@/features/remote-desktop/remote-app", async () => ({
  ...(await import("../remote-app/viewing-store")),
  ...(await import("../remote-app/stream-quality")),
  ...(await import("../remote-app/signals")),
}));

interface WebViewStubProps {
  source?: { html?: string };
  onMessage?: (event: { nativeEvent: { data: string } }) => void;
  onLoadEnd?: () => void;
  onError?: () => void;
}
interface EditorStubProps {
  accessibilityLabel?: string;
  initialValue?: string;
  onChangeText?: (text: string) => void;
  onFocus?: () => void;
  onEndEditing?: (event: { nativeEvent: { text: string } }) => void;
}
const fixture = vi.hoisted(() => ({
  props: undefined as WebViewStubProps | undefined,
  injected: [] as string[],
  handlers: new Map<
    string,
    (message: { payload: { sessionId: string; signal?: StreamSignal; code?: string } }) => void
  >(),
  open: vi.fn(),
  stop: vi.fn(),
  attach: vi.fn(),
  input: vi.fn(),
  signal: vi.fn(),
  status: vi.fn(),
  connected: true,
  connection: { type: "relay" },
  confirmChoice: true,
  editor: undefined as EditorStubProps | undefined,
  editorFocused: false,
  pointer: { finePointer: true, touchScreen: false },
  blurEditor: vi.fn(),
  focusEditor: vi.fn(),
  localClipboardRead: vi.fn(),
  localClipboardWrite: vi.fn(),
  remoteClipboardRead: vi.fn(),
  remoteClipboardWrite: vi.fn(),
  clipboardCapability: undefined as boolean | undefined,
  liveBitrateCapability: undefined as boolean | undefined,
  updateBitrate: vi.fn(),
  reportCallback: undefined as (() => void | Promise<void>) | undefined,
  reportInLayout: false,
  listApps: vi.fn(),
  launchApp: vi.fn(),
  device: {
    remoteDesktopAppRow: null as boolean | null,
    remoteDesktopOneSurfaceKeyboard: false,
    remoteDesktopPointerAcceleration: false,
  },
}));
// The switches' own storage is covered by their tests; here the viewer reads them as given.
vi.mock("@/hooks/use-settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-settings")>()),
  useAppSettings: () => ({
    settings: fixture.device,
    isLoading: false,
    error: null,
    updateSettings: async () => undefined,
  }),
}));
vi.mock("@/hooks/pointer-capabilities", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/pointer-capabilities")>()),
  usePointerCapabilities: () => fixture.pointer,
}));
vi.mock("@/components/ui/dropdown-menu", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/components/ui/dropdown-menu")>();
  return {
    ...original,
    DropdownMenuItem: (props: React.ComponentProps<typeof original.DropdownMenuItem>) => {
      if (props.children === "Copy connection report") fixture.reportCallback = props.onSelect;
      React.useLayoutEffect(() => {
        if (props.children === "Copy connection report" && fixture.reportInLayout) {
          fixture.reportInLayout = false;
          props.onSelect?.();
        }
      });
      return React.createElement(original.DropdownMenuItem, props);
    },
  };
});
vi.mock("expo-clipboard", () => ({
  getStringAsync: fixture.localClipboardRead,
  setStringAsync: fixture.localClipboardWrite,
}));
vi.mock("@/components/ui/text-input", async (importOriginal) => {
  const original = await importOriginal<Record<string, unknown>>();
  const ReactModule = await import("react");
  const EditingTextInput = ReactModule.forwardRef((props: EditorStubProps, ref) => {
    const textarea = ReactModule.useRef<HTMLTextAreaElement>(null);
    fixture.editor = props;
    ReactModule.useImperativeHandle(ref, () => ({
      focus: () => fixture.focusEditor(),
      blur: () => fixture.blurEditor(),
      isFocused: () => fixture.editorFocused,
      getText: () =>
        props.accessibilityLabel?.startsWith("Virtual Screen")
          ? (textarea.current?.value ?? props.initialValue ?? "")
          : "unfinished preedit",
      replaceText: () => undefined,
    }));
    return ReactModule.createElement("textarea", {
      ref: textarea,
      "aria-label": props.accessibilityLabel ?? "Text for remote computer",
      defaultValue: props.initialValue,
      onInput: (event: React.FormEvent<HTMLTextAreaElement>) =>
        props.onChangeText?.(event.currentTarget.value),
    });
  });
  return { ...original, EditingTextInput };
});
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: async () => fixture.confirmChoice }));
vi.mock("react-native-webview", async () => {
  const ReactModule = await import("react");
  const WebView = ReactModule.forwardRef<
    { injectJavaScript(script: string): void },
    Record<string, unknown>
  >((props, ref) => {
    fixture.props = props as WebViewStubProps;
    ReactModule.useImperativeHandle(ref, () => ({
      injectJavaScript: (script: string) => {
        fixture.injected.push(script);
      },
    }));
    return ReactModule.createElement("div", { "data-testid": "desktop-webview" });
  });
  return { WebView };
});
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => client,
  useHostRuntimeIsConnected: () => fixture.connected,
  useHostRuntimeSnapshot: () => ({ activeConnection: fixture.connection }),
}));
const client = {
  readDesktopClipboard: fixture.remoteClipboardRead,
  writeDesktopClipboard: fixture.remoteClipboardWrite,
  updateDesktopBitrate: fixture.updateBitrate,
  getDesktopStatus: fixture.status,
  listStreamApps: fixture.listApps,
  launchStreamApp: fixture.launchApp,
  openDesktopSession: fixture.open,
  stopDesktopSession: fixture.stop,
  connectDesktopSession: fixture.attach,
  sendDesktopNativeInput: fixture.input,
  sendDesktopSignal: fixture.signal,
  on: (
    type: string,
    handler: (message: {
      payload: { sessionId: string; signal?: StreamSignal; code?: string };
    }) => void,
  ) => {
    fixture.handlers.set(type, handler);
    return () => {
      fixture.handlers.delete(type);
    };
  },
};
const screens = [
  { id: "desktop-screen-1", label: "Main screen", width: 1920, height: 1080 },
  { id: "desktop-screen-2", label: "Second screen", width: 1200, height: 800 },
];
let container: HTMLDivElement;
let root: Root;
const stopViewer = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  themeState.dark = true;
  themeState.uiBaseFontSize = 14;
  useDesktopQualityPreferences.setState({ byHost: {}, fallbackByHost: {}, viewingByHost: {} });
  fixture.props = undefined;
  fixture.injected = [];
  fixture.handlers.clear();
  fixture.connected = true;
  fixture.confirmChoice = true;
  fixture.editor = undefined;
  fixture.editorFocused = false;
  fixture.clipboardCapability = undefined;
  fixture.liveBitrateCapability = undefined;
  fixture.updateBitrate.mockImplementation(
    async ({ maxBitrateKbps }: { maxBitrateKbps: number | null }) => ({
      requestId: "bitrate",
      result: {
        status: "applied",
        maxBitrateKbps,
        effectiveMaxBitrateKbps: maxBitrateKbps ?? 50_000,
      },
    }),
  );
  fixture.reportCallback = undefined;
  fixture.reportInLayout = false;
  fixture.device = {
    remoteDesktopAppRow: null,
    remoteDesktopOneSurfaceKeyboard: false,
    remoteDesktopPointerAcceleration: false,
  };
  fixture.listApps.mockResolvedValue({ sources: [] });
  fixture.launchApp.mockResolvedValue({ result: { status: "started" } });
  fixture.localClipboardRead.mockResolvedValue("device clipboard draft");
  fixture.localClipboardWrite.mockResolvedValue(true);
  fixture.remoteClipboardRead.mockResolvedValue({
    result: { status: "read", text: "computer clipboard" },
  });
  fixture.remoteClipboardWrite.mockResolvedValue({ result: { status: "written" } });
  useRemoteViewingStatus.getState().stopAll();
  fixture.status.mockResolvedValue({
    availability: { available: true, protocol: "native", screens },
  });
  let opened = 0;
  fixture.open.mockImplementation(async () => ({
    result: {
      status: "opened",
      session: {
        sessionId: `desktop-${++opened}`,
        protocol: "native",
        grant: "desktop-view",
        nativeClipboard: fixture.clipboardCapability,
        ...(fixture.liveBitrateCapability ? { liveBitrateUpdate: true } : {}),
        transport: "join-token",
        iceServers: [{ urls: "turn:relay.example", username: "u", credential: "c" }],
      },
    },
  }));
  fixture.stop.mockResolvedValue({ result: { status: "stopped" } });
});

// A failed test stops before its own cleanup; later tests would press its leftover controls.
// Unmounting a root twice is a no-op.
afterEach(async () => {
  if (!container?.isConnected) return;
  await act(async () => root.unmount());
  container.remove();
});

async function render(onBack?: () => void, title = "Computer") {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRegistriesRoot(container);
  await act(async () =>
    root.render(
      <DesktopViewer serverId="host" title={title} onBack={onBack} onStop={stopViewer} />,
    ),
  );
}

test.each([undefined, false, true])(
  "native viewer opts into audio only on advertising hosts (%s)",
  async (systemAudio) => {
    fixture.status.mockResolvedValue({
      availability: { available: true, protocol: "native", screens, systemAudio },
    });
    await render();
    await press("Start viewing");
    await vi.waitFor(() => expect(fixture.open).toHaveBeenCalledTimes(1));
    if (systemAudio === true)
      expect(fixture.open.mock.calls[0]![0]).toHaveProperty("systemAudio", true);
    else expect(fixture.open.mock.calls[0]![0]).not.toHaveProperty("systemAudio");
    await act(async () => root.unmount());
    container.remove();
  },
);

test("consent, header and live viewing notice use the resolved computer name", async () => {
  await render(undefined, "Robinson's MacBook Air");
  expect(container.textContent).toContain("Remote Desktop");
  expect(container.textContent).toContain("Robinson's MacBook Air");
  expect(container.textContent).toContain("View the desktop on Robinson's MacBook Air?");
  expect(container.textContent).not.toContain("Robinsons-MacBook-Air.local");
  await press("Start viewing");
  await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledWith("desktop-1", "join-token"));
  await pageMessage({ type: "ready" });
  expect(useRemoteViewingStatus.getState().viewers[0]?.label).toBe(
    "Robinson's MacBook Air desktop",
  );
  await act(async () =>
    root.render(<DesktopViewer serverId="host" title="Studio Mac" onStop={stopViewer} />),
  );
  expect(container.textContent).toContain("Studio Mac");
  expect(useRemoteViewingStatus.getState().viewers[0]?.label).toBe("Studio Mac desktop");
  expect(fixture.open).toHaveBeenCalledTimes(1);
  await act(async () => root.unmount());
  container.remove();
});
async function press(label: string) {
  // Menu items sit in a bottom sheet, which mounts them a few frames after it is opened.
  const button = await vi.waitFor(() => {
    const found = Array.from(
      document.querySelectorAll<HTMLElement>("button,[role='menuitem']"),
    ).find(
      (node) => node.textContent?.includes(label) || node.getAttribute("aria-label") === label,
    );
    if (!found) throw new Error(`Missing button: ${label}`);
    return found;
  });
  const items = () => document.querySelectorAll("[role='menuitem']").length;
  const inMenu = button.getAttribute("role") === "menuitem";
  const opensMenu = label === "Desktop options" && items() === 0;
  await act(async () => button.click());
  // As a person would, wait for the sheet to arrive, or to leave, before going on.
  if (inMenu) await vi.waitFor(() => expect(items()).toBe(0));
  if (opensMenu) await vi.waitFor(() => expect(items()).toBeGreaterThan(0));
}

let fullscreenTouchTimestamp = 10_000;
function fullscreenTouch(target: Element, type: string, x: number, y = 200) {
  const point = new Touch({ identifier: 0, target, clientX: x, clientY: y, pageX: x, pageY: y });
  const ending = type === "touchend" || type === "touchcancel";
  const event = new TouchEvent(type, {
    bubbles: true,
    cancelable: true,
    touches: ending ? [] : [point],
    targetTouches: ending ? [] : [point],
    changedTouches: [point],
  });
  Object.defineProperty(event, "timeStamp", { value: (fullscreenTouchTimestamp += 20) });
  target.dispatchEvent(event);
}
async function fullscreenSwipe(target: Element, from: number, to: number, vertical = false) {
  await act(async () => {
    fullscreenTouch(target, "touchstart", from);
    fullscreenTouch(target, "touchmove", from + (to > from ? 20 : -20), vertical ? 240 : 200);
    fullscreenTouch(target, "touchmove", to, vertical ? 400 : 200);
    fullscreenTouch(target, "touchend", to, vertical ? 400 : 200);
  });
}

test.each([
  { width: 320, height: 844, dark: true },
  { width: 390, height: 844, dark: false },
  { width: 844, height: 390, dark: true },
])(
  "phone full screen uses edge swipes and retains media and drafts at $width px",
  async ({ width, height, dark }) => {
    await page.viewport(width, height);
    themeState.dark = dark;
    const back = vi.fn();
    await render(back, "Computer with a long display name for the remote desktop");
    Object.assign(container.style, {
      position: "absolute",
      inset: "0",
      display: "flex",
      flexDirection: "column",
    });
    try {
      expect(page.getByRole("button", { name: "Full screen", exact: true }).query()).toBeNull();
      await press("Start viewing");
      await pageMessage({ type: "ready" });
      await page
        .getByRole("textbox", { name: "Text for remote computer" })
        .fill("Keep this remote typing draft");
      const media = page.getByTestId("desktop-webview").element();
      const editor = page.getByRole("textbox", { name: "Text for remote computer" }).element();
      const backControl = page.getByRole("button", { name: "Back", exact: true }).element();
      const stopControl = page.getByRole("button", { name: "Stop desktop" }).element();
      const opens = fixture.open.mock.calls.length;
      const stops = fixture.stop.mock.calls.length;
      for (const edge of ["left", "right"] as const) {
        await press("Full screen");
        expect(backControl).not.toBeVisible();
        expect(stopControl).not.toBeVisible();
        expect(editor).not.toBeVisible();
        expect(page.getByTestId("desktop-webview").element()).toBe(media);
        // RN Web maps the accessible, empty edge action to a button element.
        // Every ordinary viewer button remains hidden; the edge has no visible label.
        const visibleButtons = [...container.querySelectorAll<HTMLElement>("button")].filter(
          (node) => node.getClientRects().length > 0,
        );
        expect(visibleButtons).toEqual([
          page.getByTestId("desktop-fullscreen-left-edge").element(),
        ]);
        expect(visibleButtons[0]?.textContent).toBe("");
        await fullscreenSwipe(media, 120, 240);
        expect(page.getByTestId("desktop-fullscreen-edges").query()).not.toBeNull();
        const target = page.getByTestId(`desktop-fullscreen-${edge}-edge`).element();
        await fullscreenSwipe(
          target,
          edge === "left" ? 12 : width - 12,
          edge === "left" ? 130 : width - 130,
          true,
        );
        expect(page.getByTestId("desktop-fullscreen-edges").query()).not.toBeNull();
        if (edge === "left") {
          await expect
            .poll(
              () => page.getByText("Swipe inward from either edge to exit full screen").query(),
              { timeout: 5000 },
            )
            .toBeNull();
          await page.screenshot({
            path: `../../../../../../../output/remote-desktop-fullscreen-20261013/phone-${width}-fullscreen.png`,
          });
        }
        fixture.input.mockClear();
        await fullscreenSwipe(
          target,
          edge === "left" ? 12 : width - 12,
          edge === "left" ? 130 : width - 130,
        );
        expect(page.getByTestId("desktop-fullscreen-edges").query()).toBeNull();
        await expect
          .element(page.getByRole("button", { name: "Full screen", exact: true }))
          .toBeVisible();
        expect(page.getByTestId("desktop-webview").element()).toBe(media);
        expect(page.getByRole("textbox", { name: "Text for remote computer" }).element()).toBe(
          editor,
        );
        expect(fixture.editor?.initialValue).toBe("Keep this remote typing draft");
        expect((editor as HTMLTextAreaElement).value).toBe("Keep this remote typing draft");
        expect(fixture.input).not.toHaveBeenCalled();
        expect(fixture.open).toHaveBeenCalledTimes(opens);
        expect(fixture.stop).toHaveBeenCalledTimes(stops);
        expect(back).not.toHaveBeenCalled();
      }
      await page.screenshot({
        path: `../../../../../../../output/remote-desktop-fullscreen-20261013/phone-${width}-controls.png`,
      });
      await press("Full screen");
      await act(async () => fixture.props?.onError?.());
      expect(page.getByTestId("desktop-fullscreen-edges").query()).toBeNull();
      await expect.element(page.getByRole("button", { name: "Desktop options" })).toBeVisible();
    } finally {
      await act(async () => root.unmount());
      container.remove();
      await page.viewport(1280, 844);
    }
  },
);

test("Android Back exits full screen before route Back and retires its callback", async () => {
  const platform = Platform.OS;
  Object.assign(Platform, { OS: "android" });
  let hardwareBack: (() => boolean | null | undefined) | undefined;
  const remove = vi.fn();
  const subscription = vi
    .spyOn(BackHandler, "addEventListener")
    .mockImplementation((_event, callback) => {
      hardwareBack = callback as () => boolean | null | undefined;
      return { remove };
    });
  const back = vi.fn();
  try {
    await render(back);
    await press("Start viewing");
    await press("Full screen");
    expect(hardwareBack).toBeDefined();
    const retired = hardwareBack!;
    await act(async () => expect(hardwareBack?.()).toBe(true));
    expect(page.getByTestId("desktop-fullscreen-edges").query()).toBeNull();
    expect(remove).toHaveBeenCalledOnce();
    expect(retired()).toBe(false);
    expect(back).not.toHaveBeenCalled();
    expect(fixture.stop).not.toHaveBeenCalled();
    await press("Back");
    expect(back).toHaveBeenCalledOnce();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    subscription.mockRestore();
    Object.assign(Platform, { OS: platform });
  }
});

test.each([390, 1280])(
  "phone reopening restores the same host's viewing settings at %s px",
  async (width) => {
    await page.viewport(width, 900);
    await render();
    try {
      await press("Start viewing");
      await pageMessage({ type: "ready" });
      await act(async () => fixture.props?.onLoadEnd?.());
      await press("Zoom in");
      await press("Desktop options");
      await press("Fill pane (crop edges)");
      await press("Desktop options");
      await press("Performance details");
      await pageMessage({ type: "audio", available: true });
      await press("Desktop options");
      await press("Mute stream audio");
      expect(fixture.open).toHaveBeenCalledTimes(1);
      await act(async () => root.unmount());
      container.remove();

      fixture.injected = [];
      await render();
      await press("Start viewing");
      await expect.element(page.getByText("125%", { exact: true })).toBeVisible();
      await pageMessage({ type: "ready" });
      await act(async () => fixture.props?.onLoadEnd?.());
      expect(fixture.open.mock.calls.at(-1)?.[0]).toMatchObject({ grant: "desktop-control" });
      expect(fixture.injected.some((script) => script.includes("ambleSetDesktopZoom(1.25)"))).toBe(
        true,
      );
      expect(fixture.injected).toContain("window.ambleSetDesktopAudioActive(false); true;");
      await expect
        .element(page.getByText("Performance data unavailable", { exact: true }))
        .toBeVisible();
      await press("Desktop options");
      await expect
        .element(page.getByRole("menuitem", { name: "Fit whole image", exact: true }))
        .toBeVisible();
      await press("Desktop options");
      await page.screenshot({
        path: `../../../../.vitest-screenshots/desktop-native-saved-preferences-${width}.png`,
      });
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test("native virtual display settings expose custom pixel dimensions", async () => {
  fixture.status.mockResolvedValue({
    availability: {
      available: true,
      protocol: "native",
      reason: null,
      screens: [
        { id: "virtual", label: "Virtual Screen", width: 1080, height: 2400, kind: "virtual" },
      ],
      virtualDisplay: {
        state: "ready",
        modes: [{ width: 1920, height: 1080, refreshHz: 60 }],
        maxDisplays: 1,
        activeScreenId: "virtual",
        canRemove: true,
        customMode: STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
      },
    },
  });
  try {
    await render();
    await press("Start viewing");
    await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalled());
    await press("Desktop options");
    await page.getByRole("menuitem", { name: "Display settings" }).click();
    await expect
      .element(page.getByRole("textbox", { name: "Virtual Screen width" }))
      .toHaveValue("1080");
    await expect
      .element(page.getByRole("textbox", { name: "Virtual Screen height" }))
      .toHaveValue("2400");
    expect(fixture.open).toHaveBeenCalledOnce();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("native virtual screens retain the normal controls and expose display settings", async () => {
  const mode = { width: 1920, height: 1080, refreshHz: 60 };
  fixture.status.mockResolvedValue({
    availability: {
      available: true,
      protocol: "native",
      reason: null,
      screens: [{ id: "virtual", label: "Virtual Screen", ...mode, kind: "virtual" }],
      virtualDisplay: {
        state: "ready",
        modes: [mode],
        maxDisplays: 1,
        activeScreenId: "virtual",
        canRemove: true,
      },
      quality: { maxFrameRate: 120 },
    },
  });
  try {
    await render();
    await press("Start viewing");
    await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalled());
    await pageMessage({ type: "ready" });
    await press("Desktop options");
    await expect.element(page.getByRole("menuitem", { name: "Display settings" })).toBeVisible();
    await expect
      .element(page.getByRole("menuitem", { name: "Fill pane (crop edges)" }))
      .toBeVisible();
    await expect.element(page.getByRole("menuitem", { name: "Up to 60 fps" })).toBeVisible();
    await expect.element(page.getByRole("menuitem", { name: "Performance details" })).toBeVisible();
    await page.getByRole("menuitem", { name: "Display settings" }).click();
    await expect
      .element(page.getByRole("radio", { name: "1920 × 1080", exact: true }))
      .toBeVisible();
    expect(fixture.open).toHaveBeenCalledOnce();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
async function pageMessage(message: object) {
  await act(async () =>
    fixture.props?.onMessage?.({ nativeEvent: { data: JSON.stringify(message) } }),
  );
}

test.each([390, 1280])(
  "first phone stream saves monitor quality without recreating its page at %s px",
  async (width) => {
    await page.viewport(width, 900);
    fixture.status.mockResolvedValue({
      availability: {
        available: true,
        protocol: "native",
        screens: [{ id: "screen", label: "4K 75 Hz", width: 3840, height: 2160, refreshHz: 75 }],
        quality: {
          maxFrameRate: 120,
          maxBitrateKbps: 50_000,
          videoPreferences: ["motion"],
          dynamic: false,
        },
      },
    });
    await render();
    try {
      await press("Start viewing");
      await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledOnce());
      expect(fixture.open).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          maxFrameRate: 75,
          maxBitrateKbps: 50_000,
          videoPreference: "motion",
          grant: "desktop-control",
        }),
      );
      expect(fixture.open.mock.calls[0]![0]).not.toHaveProperty("maxWidth");
      expect(useDesktopQualityPreferences.getState().byHost.host).toBeUndefined();
      const pageOwner = fixture.props?.onMessage;
      await pageMessage({ type: "ready" });
      expect(useDesktopQualityPreferences.getState().byHost.host).toMatchObject({
        frameRate: 75,
        bitrateKbps: 50_000,
        resolution: null,
      });
      expect(fixture.props?.onMessage).toBe(pageOwner);
      expect(fixture.open).toHaveBeenCalledTimes(1);
      expect(fixture.stop).not.toHaveBeenCalled();
      await press("Desktop options");
      await expect.element(page.getByRole("menuitem", { name: "Up to 75 fps" })).toBeVisible();
      await new Promise((resolve) => setTimeout(resolve, 250));
      await page.screenshot({
        path: `../../../../../../../output/desktop-first-quality-20261013/native-${width}.png`,
      });
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test("phone first-use pressure saves stable quality once and fences messages from its retired page", async () => {
  fixture.status.mockResolvedValue({
    availability: {
      available: true,
      protocol: "native",
      screens: [{ id: "screen", label: "4K display", width: 3840, height: 2160, refreshHz: 120 }],
      quality: {
        maxFrameRate: 120,
        maxBitrateKbps: 50_000,
        videoPreferences: ["motion"],
        dynamic: false,
      },
    },
  });
  const started = Date.now();
  let time = started;
  const clock = vi.spyOn(Date, "now").mockImplementation(() => time);
  await render();
  try {
    await press("Start viewing");
    await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledOnce());
    const retired = fixture.props?.onMessage;
    await pageMessage({ type: "ready" });
    const stats = {
      type: "stats",
      report: [
        { type: "inbound-rtp", kind: "video", streamKey: 1, jitter: 0.1, framesPerSecond: 60 },
      ],
    };
    for (const elapsed of [6_000, 8_000]) {
      time = started + elapsed;
      await pageMessage(stats);
    }
    expect(fixture.open).toHaveBeenCalledTimes(1);
    time = started + 10_000;
    await pageMessage(stats);
    await vi.waitFor(() => expect(fixture.open).toHaveBeenCalledTimes(2));
    expect(fixture.open.mock.calls[1]![0]).toMatchObject({
      maxFrameRate: 60,
      maxBitrateKbps: 6_000,
      maxWidth: 1920,
      maxHeight: 1080,
      grant: "desktop-control",
    });
    expect(fixture.stop).toHaveBeenCalledExactlyOnceWith("desktop-1");
    time += 2_000;
    await act(async () => retired?.({ nativeEvent: { data: JSON.stringify(stats) } }));
    expect(fixture.open).toHaveBeenCalledTimes(2);
    await pageMessage({ type: "ready" });
    await pageMessage(stats);
    expect(fixture.open).toHaveBeenCalledTimes(2);
  } finally {
    clock.mockRestore();
    await act(async () => root.unmount());
    container.remove();
  }
});

async function openControlWithText() {
  fixture.open.mockResolvedValue({
    result: {
      status: "opened",
      session: {
        sessionId: "text-session",
        protocol: "native",
        grant: "desktop-control",
        transport: "join-token",
        textInput: true,
      },
    },
  });
  await render();
  await press("Start viewing");
  await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalled());
  await pageMessage({ type: "ready" });
}

test.each([
  ["disconnected", "not-configured", "Screen sharing is off on this computer"],
  ["no-screens", "not-configured", "No desktop screen is available"],
  [undefined, "platform-unsupported", "operating system cannot serve"],
  [undefined, "not-configured", "Amble can't reach this computer's screen"],
  ["disconnected", "access-denied", "does not have access"],
])(
  "phone explains %s/%s without opening capture and can reconnect",
  async (nativeHostState, reason, message) => {
    fixture.status.mockResolvedValue({
      availability: { available: false, protocol: null, nativeHostState, reason },
    });
    await render();
    try {
      await press("Start viewing");
      await vi.waitFor(() => expect(container.textContent).toContain(message));
      expect(container.textContent).not.toContain(
        "does not offer Amble native desktop viewing on this phone",
      );
      expect(fixture.open).not.toHaveBeenCalled();
      expect(fixture.attach).not.toHaveBeenCalled();
      expect(fixture.input).not.toHaveBeenCalled();
      if (nativeHostState === "disconnected" && reason === "not-configured") {
        for (const width of [390, 1280]) {
          await page.viewport(width, 844);
          await page.screenshot({
            path: `../../../../.vitest-screenshots/receiving-rd-20261009/desktop-recovery-${width}.png`,
          });
        }
      }
      fixture.status.mockResolvedValue({
        availability: { available: true, protocol: "native", screens },
      });
      await press("Desktop options");
      await press("Reconnect");
      await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledTimes(1));
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test("phone explains a saved gateway without treating it as native capture", async () => {
  fixture.status.mockResolvedValue({ availability: { available: true, protocol: "rdp" } });
  await render();
  try {
    await press("Start viewing");
    expect(container.textContent).toContain("built-in desktop capture");
    expect(fixture.open).not.toHaveBeenCalled();
    expect(fixture.attach).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("Type waits for final editing even when native focus has already left", async () => {
  await openControlWithText();
  try {
    await act(async () => fixture.editor?.onChangeText?.("unfinished preedit"));
    fixture.editorFocused = false;
    await press("Type");
    expect(fixture.blurEditor).toHaveBeenCalledOnce();
    expect(fixture.input).not.toHaveBeenCalled();
    await act(async () =>
      fixture.editor?.onEndEditing?.({ nativeEvent: { text: "中한😀\r\nfinal" } }),
    );
    expect(fixture.input).toHaveBeenCalledExactlyOnceWith("text-session", {
      kind: "text",
      text: "中한😀\nfinal",
    });
    expect(container.textContent).toContain("draft is kept");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("an old editor completion cannot finish a newer Type action", async () => {
  await openControlWithText();
  try {
    await act(async () => fixture.editor?.onChangeText?.("first"));
    await press("Type");
    const oldEditor = fixture.editor;
    await act(async () =>
      root.render(
        <DesktopViewer serverId="host" title="Computer" active={false} onStop={stopViewer} />,
      ),
    );
    await act(async () =>
      root.render(<DesktopViewer serverId="host" title="Computer" active onStop={stopViewer} />),
    );
    await act(async () => fixture.editor?.onChangeText?.("second"));
    await press("Type");
    await act(async () => oldEditor?.onEndEditing?.({ nativeEvent: { text: "stale first" } }));
    expect(fixture.input).not.toHaveBeenCalled();
    await act(async () =>
      fixture.editor?.onEndEditing?.({ nativeEvent: { text: "final second" } }),
    );
    expect(fixture.input).toHaveBeenCalledExactlyOnceWith("text-session", {
      kind: "text",
      text: "final second",
    });
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("hidden viewers reject delayed downs but release their owned presses during disconnect", async () => {
  await openControlWithText();
  try {
    await pageMessage({
      type: "input",
      event: { kind: "key", key: "a", code: "KeyA", down: true },
    });
    fixture.input.mockClear();
    await act(async () =>
      root.render(
        <DesktopViewer serverId="host" title="Computer" active={false} onStop={stopViewer} />,
      ),
    );
    await pageMessage({
      type: "input",
      event: { kind: "key", key: "b", code: "KeyB", down: true },
    });
    expect(fixture.input).not.toHaveBeenCalled();
    await pageMessage({ type: "state", state: "disconnected" });
    await pageMessage({
      type: "input",
      event: { kind: "key", key: "a", code: "KeyA", down: false },
    });
    expect(fixture.input).toHaveBeenCalledExactlyOnceWith("text-session", {
      kind: "key",
      key: "a",
      code: "KeyA",
      down: false,
    });
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("retired page message, load and error callbacks cannot act on a replacement screen", async () => {
  await openControlWithText();
  try {
    const oldPage = fixture.props;
    await press("Second screen");
    await vi.waitFor(() =>
      expect(fixture.open).toHaveBeenLastCalledWith(
        expect.objectContaining({ screenId: "desktop-screen-2" }),
      ),
    );
    await pageMessage({ type: "ready" });
    fixture.input.mockClear();
    fixture.injected = [];
    await act(async () => {
      oldPage?.onMessage?.({
        nativeEvent: {
          data: JSON.stringify({
            type: "input",
            event: {
              kind: "pointer",
              space: "normalized",
              button: "left",
              down: true,
              x: 7000,
              y: 6000,
            },
          }),
        },
      });
      oldPage?.onLoadEnd?.();
      oldPage?.onError?.();
    });
    expect(fixture.input).not.toHaveBeenCalled();
    expect(fixture.injected).toHaveLength(0);
    expect(container.textContent).toContain("Live");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("an idle retired editor cannot overwrite or submit the new screen's pending draft", async () => {
  await openControlWithText();
  try {
    await act(async () =>
      fixture.editor?.onEndEditing?.({ nativeEvent: { text: "cached final" } }),
    );
    const oldEditor = fixture.editor;
    await press("Second screen");
    await vi.waitFor(() =>
      expect(fixture.open).toHaveBeenLastCalledWith(
        expect.objectContaining({ screenId: "desktop-screen-2" }),
      ),
    );
    await pageMessage({ type: "ready" });
    await act(async () => fixture.editor?.onChangeText?.("current draft"));
    await press("Type");
    await act(async () => oldEditor?.onEndEditing?.({ nativeEvent: { text: "late old final" } }));
    expect(fixture.input).not.toHaveBeenCalled();
    await act(async () =>
      fixture.editor?.onEndEditing?.({ nativeEvent: { text: "current final" } }),
    );
    expect(fixture.input).toHaveBeenCalledExactlyOnceWith("text-session", {
      kind: "text",
      text: "current final",
    });
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("transient media disconnect keeps the same session, then reconnect resumes it", async () => {
  await render();
  await press("Start viewing");
  await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledWith("desktop-1", "join-token"));
  await pageMessage({ type: "ready" });
  await pageMessage({ type: "state", state: "disconnected" });
  expect(container.textContent).toContain("Reconnecting");
  expect(fixture.stop).not.toHaveBeenCalled();
  await pageMessage({ type: "state", state: "connected" });
  expect(container.textContent).toContain("Live");
  expect(fixture.open).toHaveBeenCalledTimes(1);
  await pageMessage({ type: "state", state: "failed" });
  expect(fixture.stop).toHaveBeenCalledWith("desktop-1");
  await act(async () => root.unmount());
  container.remove();
});

test("a legacy host keeps key controls and explains unavailable committed text", async () => {
  await render();
  await press("Start viewing");
  await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledWith("desktop-1", "join-token"));
  await pageMessage({ type: "ready" });
  expect(container.textContent).toContain("does not support committed text");
  const type = [...container.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent === "Type",
  );
  expect(type?.disabled).toBe(true);
  expect(page.getByRole("button", { name: "Keyboard tools", exact: true }).query()).toBeNull();
  await press("Desktop options");
  await press("Show keyboard tools");
  await press("Keyboard tools");
  await press("Enter");
  expect(fixture.input).toHaveBeenCalledWith("desktop-1", {
    kind: "key",
    key: "Enter",
    code: "Enter",
    down: true,
  });
  expect(fixture.input).toHaveBeenCalledWith("desktop-1", {
    kind: "key",
    key: "Enter",
    code: "Enter",
    down: false,
  });
  await act(async () => root.unmount());
  container.remove();
});
test("keyboard tools are off by default and options preserve the session and draft", async () => {
  const { i18n } = await import("@/i18n/i18next");
  await i18n.changeLanguage("en");
  await page.viewport(320, 720);
  await openControlWithText();
  try {
    const opened = fixture.open.mock.calls.length;
    const stopped = fixture.stop.mock.calls.length;
    fixture.input.mockClear();
    await act(async () => fixture.editor?.onChangeText?.("keep this draft"));
    expect(page.getByRole("button", { name: "Keyboard tools", exact: true }).query()).toBeNull();
    await expect.element(page.getByRole("button", { name: "Type", exact: true })).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Scroll up", exact: true }))
      .toBeVisible();
    await page.screenshot({
      path: "../../../../../../../output/keyboard-tools-opt-in-20261023/default-off-320.png",
    });
    await press("Desktop options");
    await press("Show keyboard tools");
    expect(useDesktopQualityPreferences.getState().viewingByHost.host?.showKeyboardTools).toBe(
      true,
    );
    await expect
      .element(page.getByRole("button", { name: "Keyboard tools", exact: true }))
      .toBeVisible();
    await page.screenshot({
      path: "../../../../../../../output/keyboard-tools-opt-in-20261023/enabled-320.png",
    });
    await press("Keyboard tools");
    await press("Ctrl modifier");
    expect(fixture.input).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await press("Desktop options");
    await press("Show keyboard tools");
    expect(useDesktopQualityPreferences.getState().viewingByHost.host?.showKeyboardTools).toBe(
      false,
    );
    expect(page.getByRole("button", { name: "Keyboard tools", exact: true }).query()).toBeNull();
    await press("Desktop options");
    await press("Show keyboard tools");
    await press("Keyboard tools");
    await press("Enter");
    expect(
      fixture.input.mock.calls.map(([, event]) => [event.kind, event.key, event.down]),
    ).toEqual([
      ["key", "Enter", true],
      ["key", "Enter", false],
    ]);
    expect(fixture.open).toHaveBeenCalledTimes(opened);
    expect(fixture.stop).toHaveBeenCalledTimes(stopped);
    expect(fixture.editor?.initialValue).toBe("keep this draft");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
function hostSignal(sessionId: string, signal: StreamSignal) {
  fixture.handlers.get("stream.desktop.signal")?.({ payload: { sessionId, signal } });
}

test("Back delegates navigation without stopping; viewer ownership teardown stops the session", async () => {
  const back = vi.fn();
  await render(back);
  await press("Start viewing");
  await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledWith("desktop-1", "join-token"));
  await press("Back");
  expect(back).toHaveBeenCalledOnce();
  expect(fixture.stop).not.toHaveBeenCalled();
  await act(async () => root.unmount());
  expect(fixture.stop).toHaveBeenCalledWith("desktop-1");
  container.remove();
});

async function visibleHeaderStop() {
  const stops = container.querySelectorAll<HTMLElement>(
    '[data-testid="whole-desktop-native-stop"]',
  );
  expect(stops).toHaveLength(1);
  const stop = stops[0]!;
  expect(stop.getAttribute("aria-label")).toBe("Stop desktop");
  expect(stop.textContent).toBe("Stop");
  await expect
    .element(page.getByRole("button", { name: "Stop desktop", exact: true }))
    .toBeVisible();
  const options = container.querySelector('[aria-label="Desktop options"]');
  expect(options).not.toBeNull();
  expect(options!.getAttribute("aria-expanded")).toBe("false");
  expect(document.querySelector('[role="menuitem"]')).toBeNull();
  return stop;
}

test("Stop ends the session after confirmation and cancellation keeps it", async () => {
  await render();
  let unmounted = false;
  try {
    await press("Start viewing");
    await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledWith("desktop-1", "join-token"));
    const stop = await visibleHeaderStop();
    fixture.confirmChoice = false;
    await act(async () => stop.click());
    expect(stopViewer).not.toHaveBeenCalled();
    expect(fixture.stop).not.toHaveBeenCalled();
    expect(fixture.open).toHaveBeenCalledOnce();
    expect(fixture.attach).toHaveBeenCalledOnce();
    expect(await visibleHeaderStop()).toBe(stop);
    fixture.confirmChoice = true;
    await act(async () => stop.click());
    expect(stopViewer).toHaveBeenCalledOnce();
    expect(fixture.stop).not.toHaveBeenCalled();
    await act(async () => root.unmount());
    unmounted = true;
    expect(fixture.stop.mock.calls).toEqual([["desktop-1"]]);
  } finally {
    if (!unmounted) await act(async () => root.unmount());
    container.remove();
  }
});

test("header Stop preserves confirmation before consent without opening a desktop session", async () => {
  await render();
  try {
    const stop = await visibleHeaderStop();
    fixture.confirmChoice = false;
    await act(async () => stop.click());
    expect(stopViewer).not.toHaveBeenCalled();
    expect(container.textContent).toContain("View the desktop on Computer?");
    fixture.confirmChoice = true;
    await act(async () => stop.click());
    expect(stopViewer).toHaveBeenCalledOnce();
    expect(fixture.open).not.toHaveBeenCalled();
    expect(fixture.attach).not.toHaveBeenCalled();
    expect(fixture.stop).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("confirmed header Stop tears down only the selected replacement session", async () => {
  await render();
  let unmounted = false;
  try {
    await press("Start viewing");
    await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledWith("desktop-1", "join-token"));
    await press("Second screen");
    await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledWith("desktop-2", "join-token"));
    expect(fixture.stop.mock.calls).toEqual([["desktop-1"]]);
    const stop = await visibleHeaderStop();
    await act(async () => stop.click());
    expect(stopViewer).toHaveBeenCalledOnce();
    expect(fixture.stop.mock.calls).toEqual([["desktop-1"]]);
    await act(async () => root.unmount());
    unmounted = true;
    expect(fixture.stop.mock.calls).toEqual([["desktop-1"], ["desktop-2"]]);
  } finally {
    if (!unmounted) await act(async () => root.unmount());
    container.remove();
  }
});

test("header Stop remains available during native startup recovery", async () => {
  await render();
  try {
    await press("Start viewing");
    await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledWith("desktop-1", "join-token"));
    await act(async () => fixture.props?.onError?.());
    expect(container.textContent).toContain("Desktop video could not load");
    expect(fixture.stop.mock.calls).toEqual([["desktop-1"]]);
    const stop = await visibleHeaderStop();
    await act(async () => stop.click());
    expect(stopViewer).toHaveBeenCalledOnce();
    expect(fixture.stop.mock.calls).toEqual([["desktop-1"]]);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
  expect(fixture.stop.mock.calls).toEqual([["desktop-1"]]);
});

test.each([
  { width: 320, dark: true, fontSize: 15, longName: true },
  { width: 390, dark: true, fontSize: 15, longName: true },
  { width: 393, dark: true, fontSize: 15, longName: false },
  { width: 1280, dark: true, fontSize: 14, longName: true },
  { width: 320, dark: false, fontSize: 15, longName: true },
  { width: 390, dark: false, fontSize: 15, longName: true },
  { width: 320, dark: true, fontSize: 22, longName: true },
  { width: 390, dark: false, fontSize: 22, longName: true },
])(
  "native Stop and options share the top row at $width px, dark=$dark, font=$fontSize",
  async ({ width, dark, fontSize, longName }) => {
    themeState.dark = dark;
    themeState.uiBaseFontSize = fontSize;
    await page.viewport(width, 844);
    const title = longName
      ? "Robinson's development computer with a very long saved name for the second floor studio"
      : "Main PC";
    const returnToAgent = vi.fn();
    await render(returnToAgent, title);
    Object.assign(container.style, {
      position: "absolute",
      top: "0",
      left: "0",
      width: `${width}px`,
      height: "844px",
      display: "flex",
      flexDirection: "column",
    });
    try {
      await act(async () =>
        root.render(
          <DesktopViewer
            serverId="host"
            title={title}
            onBack={returnToAgent}
            backLabel="Return to Agent"
            onStop={stopViewer}
          />,
        ),
      );
      const assertFits = async () => {
        const stop = await visibleHeaderStop();
        const bounds = stop.getBoundingClientRect();
        const header = container.querySelector<HTMLElement>(
          '[data-testid="whole-desktop-native-header-row"]',
        )!;
        const headerBounds = header.getBoundingClientRect();
        expect(header.dataset.testid).toBe("whole-desktop-native-header-row");
        const back = header.querySelector<HTMLElement>('[aria-label="Return to Agent"]')!;
        const options = header.querySelector<HTMLElement>('[aria-label="Desktop options"]')!;
        expect(back.textContent).toBe("Agent");
        const identity = header.querySelector<HTMLElement>(
          `[aria-label="Remote Desktop, ${title}"]`,
        )!;
        expect(identity.textContent).toContain(title);
        const actions = header.querySelector<HTMLElement>(
          '[data-testid="whole-desktop-native-header-actions"]',
        )!;
        expect(actions.contains(back) && actions.contains(stop) && actions.contains(options)).toBe(
          true,
        );
        expect(identity.getBoundingClientRect().right).toBeLessThanOrEqual(
          back.getBoundingClientRect().left,
        );
        expect(back.getBoundingClientRect().right).toBeLessThanOrEqual(
          stop.getBoundingClientRect().left,
        );
        expect(options.querySelectorAll('[data-icon="Ellipsis"]')).toHaveLength(1);
        for (const item of [back, identity, stop, options]) {
          const itemBounds = item.getBoundingClientRect();
          expect(itemBounds.top + itemBounds.height / 2).toBeCloseTo(
            headerBounds.top + headerBounds.height / 2,
            1,
          );
          expect(itemBounds.left).toBeGreaterThanOrEqual(headerBounds.left);
          expect(itemBounds.right).toBeLessThanOrEqual(headerBounds.right);
        }
        expect(stop.getBoundingClientRect().right).toBeLessThanOrEqual(
          options.getBoundingClientRect().left,
        );
        expect(bounds.width).toBeGreaterThanOrEqual(44);
        // Touch-sized in the compact layout; the md pointer geometry (32 minimum) from md up.
        expect(bounds.height).toBeGreaterThanOrEqual(width < 600 ? 44 : 32);
        expect(bounds.left).toBeGreaterThanOrEqual(0);
        expect(bounds.right).toBeLessThanOrEqual(width);
        expect(bounds.top).toBeGreaterThanOrEqual(headerBounds.top);
        expect(bounds.bottom).toBeLessThanOrEqual(headerBounds.bottom);
        expect(bounds.bottom).toBeLessThanOrEqual(844);
        expect(header.scrollWidth).toBeLessThanOrEqual(header.clientWidth + 1);
        const hit = document.elementFromPoint(
          bounds.left + bounds.width / 2,
          bounds.top + bounds.height / 2,
        );
        expect(hit === stop || (hit !== null && stop.contains(hit))).toBe(true);
        const label = [...stop.querySelectorAll<HTMLElement>("*")].find(
          (node) => node.childElementCount === 0 && node.textContent === "Stop",
        );
        expect(label).toBeDefined();
        expect(label!.scrollWidth).toBeLessThanOrEqual(label!.clientWidth + 1);
        const icon = stop.querySelector<SVGSVGElement>("svg");
        expect(icon).not.toBeNull();
        expect(icon!.querySelector("path[d]")).not.toBeNull();
        expect(icon!.querySelector("rect")).not.toBeNull();
        const iconBounds = icon!.getBoundingClientRect();
        const labelBounds = label!.getBoundingClientRect();
        expect(iconBounds.width).toBe(18);
        expect(iconBounds.height).toBe(18);
        const border = getComputedStyle(stop);
        const leftInset = iconBounds.left - bounds.left - parseFloat(border.borderLeftWidth);
        const rightInset = bounds.right - labelBounds.right - parseFloat(border.borderRightWidth);
        // Two decimal places allow only subpixel rounding, not missing padding.
        expect(leftInset).toBeCloseTo(12, 2);
        expect(rightInset).toBeCloseTo(12, 2);
        expect(labelBounds.left - iconBounds.right).toBeCloseTo(4, 2);
        expect(iconBounds.top + iconBounds.height / 2).toBeCloseTo(
          labelBounds.top + labelBounds.height / 2,
          2,
        );
        const topInset =
          Math.min(iconBounds.top, labelBounds.top) -
          bounds.top -
          parseFloat(border.borderTopWidth);
        const bottomInset =
          bounds.bottom -
          Math.max(iconBounds.bottom, labelBounds.bottom) -
          parseFloat(border.borderBottomWidth);
        expect(topInset).toBeGreaterThanOrEqual(8);
        expect(bottomInset).toBeGreaterThanOrEqual(8);
        expect(topInset).toBeCloseTo(bottomInset, 2);
        const text = document.createRange();
        text.selectNodeContents(label!);
        const textBounds = text.getBoundingClientRect();
        expect(textBounds.left).toBeGreaterThanOrEqual(bounds.left);
        expect(textBounds.right).toBeLessThanOrEqual(bounds.right);
        expect(textBounds.top).toBeGreaterThanOrEqual(bounds.top);
        expect(textBounds.bottom).toBeLessThanOrEqual(bounds.bottom);
        return stop;
      };
      await assertFits();
      const capture = `../../../../../../output/native-desktop-header-20261012/header-${width}-${dark ? "dark" : "light"}-${fontSize}`;
      await page.screenshot({ path: `${capture}-consent.png` });
      await press("Start viewing");
      await vi.waitFor(() =>
        expect(fixture.attach).toHaveBeenCalledWith("desktop-1", "join-token"),
      );
      await pageMessage({ type: "ready" });
      const stop = await assertFits();
      const viewingControls = container.querySelector<HTMLElement>(
        '[data-testid="whole-desktop-native-viewing-controls"]',
      )!;
      expect(viewingControls.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        container
          .querySelector<HTMLElement>('[data-testid="whole-desktop-native-header-row"]')!
          .getBoundingClientRect().bottom,
      );
      expect(viewingControls.scrollWidth).toBeLessThanOrEqual(viewingControls.clientWidth + 1);
      await expect
        .element(page.getByRole("button", { name: "View only", exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Zoom in", exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Return to Agent", exact: true }))
        .toBeVisible();
      await page.screenshot({ path: `${capture}-viewing.png` });
      fixture.confirmChoice = false;
      await act(async () => stop.click());
      expect(stopViewer).not.toHaveBeenCalled();
      expect(fixture.stop).not.toHaveBeenCalled();
      expect(fixture.open).toHaveBeenCalledOnce();
      expect(returnToAgent).not.toHaveBeenCalled();
      await assertFits();
    } finally {
      await act(async () => root.unmount());
      container.remove();
      await page.viewport(1280, 844);
    }
  },
);

test("Desktop options default to Fit and retain Fill and Reconnect without changing Fit's session", async () => {
  await render();
  await press("Start viewing");
  await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledWith("desktop-1", "join-token"));
  expect(fixture.props?.source?.html).toContain('style="object-fit:contain"');
  await act(async () => fixture.props?.onLoadEnd?.());
  await press("Desktop options");
  await press("Fill pane (crop edges)");
  expect(fixture.injected.at(-1)).toContain("style.objectFit = 'cover'");
  expect(fixture.open).toHaveBeenCalledTimes(1);
  fixture.injected = [];
  await act(async () => fixture.props?.onLoadEnd?.());
  expect(fixture.injected.some((script) => script.includes("style.objectFit = 'cover'"))).toBe(
    true,
  );
  await press("Desktop options");
  await press("Fit whole image");
  expect(fixture.injected.at(-1)).toContain("style.objectFit = 'contain'");
  expect(fixture.open).toHaveBeenCalledTimes(1);
  await press("Desktop options");
  await press("Reconnect");
  await vi.waitFor(() => expect(fixture.open).toHaveBeenCalledTimes(2));
  await act(async () => root.unmount());
  container.remove();
});

test("audio options reflect received audio and hiding the retained viewer mutes without reopening", async () => {
  await render();
  expect(container.textContent).toContain("system audio");
  await press("Start viewing");
  await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledWith("desktop-1", "join-token"));
  await act(async () => fixture.props?.onLoadEnd?.());
  await press("Desktop options");
  expect(document.body.textContent).toContain("Host audio is unavailable in this stream.");
  await press("Desktop options");
  await pageMessage({ type: "audio", available: true });
  await press("Desktop options");
  await press("Mute stream audio");
  expect(fixture.injected).toContain("window.ambleSetDesktopAudioActive(false); true;");
  await act(async () =>
    root.render(
      <DesktopViewer serverId="host" title="Computer" active={false} onStop={stopViewer} />,
    ),
  );
  expect(fixture.open).toHaveBeenCalledTimes(1);
  await act(async () => root.unmount());
  container.remove();
});

test.each([false, true])(
  "hide/show restores the previous audio mute choice (%s) without reopening",
  async (muted) => {
    await render();
    try {
      await press("Start viewing");
      await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledTimes(1));
      await act(async () => fixture.props?.onLoadEnd?.());
      await pageMessage({ type: "audio", available: true });
      if (muted) {
        await press("Desktop options");
        await press("Mute stream audio");
      }
      for (let cycle = 0; cycle < 2; cycle++) {
        fixture.injected = [];
        await act(async () =>
          root.render(
            <DesktopViewer serverId="host" title="Computer" active={false} onStop={stopViewer} />,
          ),
        );
        // Already-muted audio needs no redundant injection; the current page remains muted.
        if (!muted)
          expect(fixture.injected).toContain("window.ambleSetDesktopAudioActive(false); true;");
        expect(fixture.injected).not.toContain("window.ambleSetDesktopAudioActive(true); true;");
        await act(async () =>
          root.render(
            <DesktopViewer serverId="host" title="Computer" active onStop={stopViewer} />,
          ),
        );
        if (!muted)
          expect(fixture.injected).toContain("window.ambleSetDesktopAudioActive(true); true;");
        else
          expect(fixture.injected).not.toContain("window.ambleSetDesktopAudioActive(true); true;");
        expect(fixture.open).toHaveBeenCalledTimes(1);
        expect(fixture.stop).not.toHaveBeenCalled();
      }
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test("Return to Agent uses the header callback without stopping the retained session", async () => {
  const returnToAgent = vi.fn();
  await render();
  try {
    await press("Start viewing");
    await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledTimes(1));
    await act(async () =>
      root.render(
        <DesktopViewer
          serverId="host"
          title="Computer"
          onStop={stopViewer}
          onBack={returnToAgent}
          backLabel="Return to Agent"
          switchScopeKey="host:1:draft-a"
        />,
      ),
    );
    await press("Return to Agent");
    expect(returnToAgent).toHaveBeenCalledTimes(1);
    expect(stopViewer).not.toHaveBeenCalled();
    expect(fixture.stop).not.toHaveBeenCalled();
    expect(fixture.open).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("phone desktop viewer applies a selected frame-rate cap to its next session", async () => {
  fixture.status.mockResolvedValue({
    availability: {
      available: true,
      protocol: "native",
      screens,
      quality: { maxBitrateKbps: 50_000, maxFrameRate: 120, dynamic: false },
    },
  });
  await render();
  await press("Start viewing");
  await vi.waitFor(() => expect(fixture.open).toHaveBeenCalledTimes(1));
  await press("Desktop options");
  await press("Up to 60 fps");
  await vi.waitFor(() => expect(fixture.open).toHaveBeenCalledTimes(2));
  expect(fixture.open.mock.calls[1]?.[0]).toMatchObject({ maxFrameRate: 60 });
  await act(async () => root.unmount());
  container.remove();
});

test("phone viewer requires an explicit start and uses relay TURN credentials for whole desktop", async () => {
  await render();
  expect(fixture.open).not.toHaveBeenCalled();
  await press("Start viewing");
  await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledWith("desktop-1", "join-token"));
  expect(fixture.open).toHaveBeenCalledWith({
    mode: "native",
    screenId: "desktop-screen-1",
    grant: "desktop-control",
  });
  expect(fixture.props?.source?.html).toContain("RTCPeerConnection");
  await act(async () => hostSignal("desktop-1", { kind: "offer", sdp: "offer" }));
  await act(async () => hostSignal("desktop-1", { kind: "candidate", candidate: "candidate:1" }));
  expect(fixture.injected).toEqual([]);
  await act(async () => fixture.props?.onLoadEnd?.());
  // The page gets its audio bitrate cap first, then whether to play audio at all.
  expect(fixture.injected[0]).toContain("ambleSetDesktopAudioKbps");
  expect(fixture.injected[1]).toContain("ambleSetDesktopAudioActive");
  const iceIndex = fixture.injected.findIndex((script) => script.includes("__lyreRemoteAppIce"));
  expect(iceIndex).toBeGreaterThan(0);
  expect(fixture.injected[iceIndex]).toContain("turn:relay.example");
  expect(fixture.injected[iceIndex + 1]).toContain('"kind":"offer"');
  expect(fixture.injected.filter((script) => script.includes("__lyreRemoteApp"))).toHaveLength(2);
  await pageMessage({ type: "answer", signal: { kind: "answer", sdp: "answer" } });
  expect(fixture.signal).toHaveBeenCalledWith("desktop-1", { kind: "answer", sdp: "answer" });
  expect(fixture.injected.at(-1)).toContain('"candidate":"candidate:1"');
  await pageMessage({ type: "input", event: { kind: "key", key: "KeyA", down: true } });
  expect(fixture.input).not.toHaveBeenCalled();
  await act(async () => root.unmount());
  expect(fixture.stop).toHaveBeenCalledWith("desktop-1");
  expect(fixture.handlers.size).toBe(0);
  container.remove();
});

test("iOS whole-desktop mirror can start over an authenticated relay", async () => {
  const platform = Platform.OS;
  Object.assign(Platform, { OS: "ios" });
  try {
    await render();
    await press("Start viewing");
    await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledWith("desktop-1", "join-token"));
    await act(async () => hostSignal("desktop-1", { kind: "offer", sdp: "offer" }));
    await act(async () => fixture.props?.onLoadEnd?.());
    expect(fixture.injected[0]).toContain("ambleSetDesktopAudioKbps");
    expect(fixture.injected[1]).toContain("ambleSetDesktopAudioActive");
    const iceIndex = fixture.injected.findIndex((script) => script.includes("__lyreRemoteAppIce"));
    expect(iceIndex).toBeGreaterThan(0);
    expect(fixture.injected[iceIndex]).toContain("turn:relay.example");
    expect(fixture.injected[iceIndex + 1]).toContain('"kind":"offer"');
  } finally {
    await act(async () => root.unmount());
    container.remove();
    Object.assign(Platform, { OS: platform });
  }
});

test("control and screen changes reopen the selected native session, then revocation stops input", async () => {
  await render();
  await press("Start viewing");
  await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledWith("desktop-1", "join-token"));
  expect(fixture.open).toHaveBeenLastCalledWith({
    mode: "native",
    screenId: "desktop-screen-1",
    grant: "desktop-control",
  });
  await press("View only");
  await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledWith("desktop-2", "join-token"));
  expect(fixture.stop).toHaveBeenCalledWith("desktop-1");
  expect(fixture.open).toHaveBeenLastCalledWith({
    mode: "native",
    screenId: "desktop-screen-1",
    grant: "desktop-view",
  });
  await press("Take control");
  await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledWith("desktop-3", "join-token"));
  expect(fixture.stop).toHaveBeenCalledWith("desktop-2");
  expect(fixture.open).toHaveBeenLastCalledWith({
    mode: "native",
    screenId: "desktop-screen-1",
    grant: "desktop-control",
  });
  await press("Second screen");
  await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledWith("desktop-4", "join-token"));
  expect(fixture.open).toHaveBeenLastCalledWith({
    mode: "native",
    screenId: "desktop-screen-2",
    grant: "desktop-control",
  });
  await pageMessage({ type: "ready" });
  await pageMessage({
    type: "input",
    event: { kind: "pointer", x: 8192, y: 8192, space: "normalized", down: true },
  });
  expect(fixture.input).toHaveBeenCalledWith("desktop-4", {
    kind: "pointer",
    x: 8192,
    y: 8192,
    space: "normalized",
    down: true,
  });
  await pageMessage({ type: "input", event: { kind: "key", key: "KeyA", down: true } });
  expect(fixture.input).toHaveBeenCalledWith("desktop-4", { kind: "key", key: "KeyA", down: true });
  await press("Scroll down");
  expect(fixture.input).toHaveBeenCalledWith("desktop-4", { kind: "scroll", dx: 0, dy: -3 });
  await act(async () =>
    fixture.handlers.get("stream.desktop.ended")?.({
      payload: { sessionId: "desktop-4", code: "STREAM_REVOKED" },
    }),
  );
  expect(container.textContent).toContain("Desktop access ended");
  expect(fixture.stop).toHaveBeenCalledWith("desktop-4");
  await act(async () => root.unmount());
  container.remove();
});

test("denied desktop access never attaches a phone viewer or enables input", async () => {
  fixture.open.mockResolvedValueOnce({
    result: { status: "denied", code: "STREAM_ACCESS_DENIED" },
  });
  await render();
  await press("Start viewing");
  await vi.waitFor(() =>
    expect(container.textContent).toContain("requires Amble Premium or above"),
  );
  expect(fixture.attach).not.toHaveBeenCalled();
  expect(fixture.input).not.toHaveBeenCalled();
  await act(async () => root.unmount());
  container.remove();
});

test("host view-only permission preserves phone viewing and disables Take control", async () => {
  fixture.status.mockResolvedValue({
    availability: {
      available: true,
      protocol: "native",
      grant: "desktop-view",
      screens: [{ id: "screen", label: "Display", width: 1280, height: 720 }],
    },
  });
  await render();
  await press("Start viewing");
  await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledOnce());
  expect(fixture.open.mock.calls[0]?.[0]).toMatchObject({ grant: "desktop-view" });
  await expect
    .element(page.getByRole("button", { name: "Take control", exact: true }))
    .toBeDisabled();
  expect(container.textContent).toContain(
    "The owner has allowed viewing only for this connection.",
  );
  expect(fixture.input).not.toHaveBeenCalled();
  await act(async () => root.unmount());
  container.remove();
});

test.each([
  ["page-load", "Desktop video could not load"],
  ["peer-video", "desktop video is unavailable"],
  ["peer-connection", "desktop connection ended"],
])(
  "a local %s failure retains its recovery instead of reporting the host stop as revocation",
  async (failure, recoveryMessage) => {
    const ended = vi.fn();
    await render();
    await act(async () =>
      root.render(
        <DesktopViewer
          serverId="host"
          title="MacBook Air"
          onStop={stopViewer}
          onSessionEnded={ended}
        />,
      ),
    );
    await press("Start viewing");
    await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledOnce());
    if (failure === "page-load") await act(async () => fixture.props?.onError?.());
    else if (failure === "peer-video")
      await pageMessage({ type: "error", code: "PEER_VIDEO_FAILED" });
    else await pageMessage({ type: "state", state: "failed" });
    expect(fixture.stop).toHaveBeenCalledWith("desktop-1");
    expect(container.textContent).toContain(recoveryMessage);
    const recovery = container.textContent;
    await act(async () =>
      fixture.handlers.get("stream.desktop.ended")?.({
        payload: { sessionId: "desktop-1", code: "STREAM_REVOKED" },
      }),
    );
    expect(ended).not.toHaveBeenCalled();
    expect(container.textContent).toBe(recovery);
    if (failure === "page-load") {
      await page.viewport(390, 844);
      await page.screenshot({
        path: "../../../../.vitest-screenshots/receiving-rd-20261009/startup-recovery-390.png",
      });
    }
    await press("Desktop options");
    await press("Reconnect");
    await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledWith("desktop-2", "join-token"));
    expect(fixture.stop).not.toHaveBeenCalledWith("desktop-2");
    expect(ended).not.toHaveBeenCalled();
    await act(async () => root.unmount());
    container.remove();
  },
);

test("genuine host revocation notifies once and a retired handler cannot end its replacement", async () => {
  const ended = vi.fn();
  await render();
  await act(async () =>
    root.render(
      <DesktopViewer
        serverId="host"
        title="MacBook Air"
        onStop={stopViewer}
        onSessionEnded={ended}
      />,
    ),
  );
  await press("Start viewing");
  await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledOnce());
  const retired = fixture.handlers.get("stream.desktop.ended");
  await act(async () => {
    retired?.({ payload: { sessionId: "desktop-1", code: "STREAM_REVOKED" } });
    retired?.({ payload: { sessionId: "desktop-1", code: "STREAM_REVOKED" } });
  });
  expect(ended).toHaveBeenCalledExactlyOnceWith("STREAM_REVOKED");
  await press("Desktop options");
  await press("Reconnect");
  await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledWith("desktop-2", "join-token"));
  await act(async () => retired?.({ payload: { sessionId: "desktop-1", code: "STREAM_REVOKED" } }));
  expect(ended).toHaveBeenCalledOnce();
  expect(fixture.stop).not.toHaveBeenCalledWith("desktop-2");
  await act(async () => root.unmount());
  container.remove();
});

test("app-only status denial prevents a native desktop open", async () => {
  fixture.status.mockResolvedValueOnce({
    availability: { available: false, protocol: null, reason: "access-denied" },
  });
  await render();
  await press("Start viewing");
  await vi.waitFor(() => expect(container.textContent).toContain("does not have access"));
  expect(fixture.open).not.toHaveBeenCalled();
  expect(fixture.attach).not.toHaveBeenCalled();
  await act(async () => root.unmount());
  container.remove();
});

test("a late native open after leaving the phone route releases the host session", async () => {
  let resolveOpen!: (result: unknown) => void;
  fixture.open.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveOpen = resolve;
      }),
  );
  await render();
  await press("Start viewing");
  await vi.waitFor(() => expect(fixture.open).toHaveBeenCalledOnce());
  await act(async () => root.unmount());
  await act(async () =>
    resolveOpen({
      result: {
        status: "opened",
        session: {
          sessionId: "late",
          protocol: "native",
          transport: "join-token",
          grant: "desktop-view",
        },
      },
    }),
  );
  expect(fixture.stop).toHaveBeenCalledWith("late");
  expect(fixture.attach).not.toHaveBeenCalled();
  container.remove();
});

const motionQuality = {
  maxBitrateKbps: 50_000,
  maxFrameRate: 120,
  videoPreferences: ["detail", "motion"],
  dynamic: false,
};

test("a host selection uses only that host's saved quality", async () => {
  useDesktopQualityPreferences.getState().update("host", { videoPreference: "detail" });
  fixture.status.mockResolvedValue({
    availability: { available: true, protocol: "native", screens, quality: motionQuality },
  });
  useDesktopQualityPreferences
    .getState()
    .update("other", { videoPreference: "motion", frameRate: 120 });
  await render();
  try {
    await press("Start viewing");
    await vi.waitFor(() => expect(fixture.open).toHaveBeenCalledOnce());
    expect(fixture.open.mock.calls[0]?.[0]).toHaveProperty("videoPreference", "detail");
    expect(fixture.open.mock.calls[0]?.[0]).not.toHaveProperty("maxFrameRate");
    await act(async () =>
      root.render(<DesktopViewer serverId="other" title="Other computer" onStop={stopViewer} />),
    );
    await vi.waitFor(() => expect(fixture.open).toHaveBeenCalledTimes(2));
    expect(fixture.open.mock.calls[1]?.[0]).toMatchObject({
      videoPreference: "motion",
      maxFrameRate: 120,
    });
    expect(fixture.stop).toHaveBeenCalledWith("desktop-1");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("phone motion reconnects only this view, preserves draft and explicit FPS, and reports source cadence", async () => {
  fixture.status.mockResolvedValue({
    availability: {
      available: true,
      protocol: "native",
      screens: [{ ...screens[0], refreshHz: 30 }],
      quality: motionQuality,
    },
  });
  await render();
  try {
    await press("Start viewing");
    await vi.waitFor(() => expect(fixture.open).toHaveBeenCalledTimes(1));
    await pageMessage({ type: "ready" });
    await act(async () => fixture.editor?.onChangeText?.("keep this draft"));
    await press("Desktop options");
    await press("Up to 120 fps");
    await press("Desktop options");
    await press("Smoother motion");
    await vi.waitFor(() =>
      expect(fixture.open.mock.calls.at(-1)?.[0]).toMatchObject({
        videoPreference: "motion",
        maxFrameRate: 120,
        grant: "desktop-control",
      }),
    );
    await pageMessage({ type: "ready" });
    expect(fixture.editor?.initialValue).toBe("keep this draft");
    await press("Desktop options");
    expect(document.body.textContent).toContain("Auto · up to 60 fps");
    expect(document.body.textContent).toContain("Source screen: 30 Hz");
    expect(document.body.textContent).toContain("Choose 60 Hz or higher");
    for (const width of [390, 1280]) {
      await page.viewport(width, 844);
      await expect.element(page.getByRole("menuitem", { name: "Smoother motion" })).toBeVisible();
      // Capture the settled menu rather than its opening/viewport animation.
      await new Promise((resolve) => setTimeout(resolve, 400));
      await page.screenshot({
        path: `../../../../.vitest-screenshots/receiving-rd-20261009/phone-quality-themed-${width}.png`,
      });
    }
    await press("Auto · up to 60 fps");
    await vi.waitFor(() =>
      expect(fixture.open.mock.calls.at(-1)?.[0]).not.toHaveProperty("maxFrameRate"),
    );
    expect(useDesktopQualityPreferences.getState().byHost.host?.videoPreference).toBe("motion");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("old phone hosts omit saved preference and explicit limits without overwriting them", async () => {
  useDesktopQualityPreferences.getState().update("host", {
    videoPreference: "motion",
    frameRate: 120,
    bitrateKbps: 8000,
    resolution: { width: 1920, height: 1080 },
  });
  await render();
  try {
    await press("Start viewing");
    await vi.waitFor(() => expect(fixture.open).toHaveBeenCalledOnce());
    expect(fixture.open.mock.calls[0]?.[0]).toEqual({
      mode: "native",
      screenId: "desktop-screen-1",
      grant: "desktop-control",
    });
    await press("Desktop options");
    expect(document.body.textContent).not.toContain("Smoother motion");
    expect(document.body.textContent).not.toContain("Up to 120 fps");
    expect(useDesktopQualityPreferences.getState().byHost.host?.frameRate).toBe(120);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("a saved motion preference keeps automatic 30 fps on hosts without motion support", async () => {
  useDesktopQualityPreferences.getState().update("host", { videoPreference: "motion" });
  fixture.status.mockResolvedValue({
    availability: {
      available: true,
      protocol: "native",
      screens,
      quality: { maxBitrateKbps: 50000, maxFrameRate: 120, dynamic: false },
    },
  });
  await render();
  try {
    await press("Start viewing");
    await vi.waitFor(() => expect(fixture.open).toHaveBeenCalledOnce());
    expect(fixture.open.mock.calls[0]?.[0]).not.toHaveProperty("videoPreference");
    await press("Desktop options");
    await expect.element(page.getByRole("menuitem", { name: "Auto · up to 30 fps" })).toBeVisible();
    expect(document.body.textContent).not.toContain("Auto · up to 60 fps");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("quality survives same-source reopen and stop/remount; hiding retains the current session", async () => {
  fixture.status.mockResolvedValue({
    availability: { available: true, protocol: "native", screens, quality: motionQuality },
  });
  await render();
  try {
    await press("Start viewing");
    await press("Desktop options");
    await press("Smoother motion");
    await vi.waitFor(() => expect(fixture.open).toHaveBeenCalledTimes(2));
    await act(async () =>
      root.render(
        <DesktopViewer serverId="host" title="Computer" active={false} onStop={stopViewer} />,
      ),
    );
    expect(fixture.open).toHaveBeenCalledTimes(2);
    await press("Desktop options");
    await press("Text clarity");
    expect(useDesktopQualityPreferences.getState().byHost.host?.videoPreference).toBe("motion");
    expect(fixture.open).toHaveBeenCalledTimes(2);
    await act(async () =>
      root.render(<DesktopViewer serverId="host" title="Computer" active onStop={stopViewer} />),
    );
    expect(fixture.open).toHaveBeenCalledTimes(2);
    await act(async () => root.unmount());
    root = createRegistriesRoot(container);
    await act(async () =>
      root.render(<DesktopViewer serverId="host" title="Computer" onStop={stopViewer} />),
    );
    expect(fixture.open).toHaveBeenCalledTimes(2);
    await press("Start viewing");
    await vi.waitFor(() => expect(fixture.open).toHaveBeenCalledTimes(3));
    expect(fixture.open.mock.calls.at(-1)?.[0]).toHaveProperty("videoPreference", "motion");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

async function prepareLiveControl() {
  await render();
  await press("Start viewing");
  await pageMessage({ type: "ready" });
  await act(async () => fixture.props?.onLoadEnd?.());
}

test.each([true, false])(
  "phone bitrate controls preserve live support and older-host fallback (%s)",
  async (supported) => {
    fixture.liveBitrateCapability = supported;
    fixture.status.mockResolvedValue({
      availability: {
        available: true,
        protocol: "native",
        screens,
        quality: { maxBitrateKbps: 50_000, maxFrameRate: 120, dynamic: false },
      },
    });
    await render();
    try {
      await press("Start viewing");
      await pageMessage({ type: "ready" });
      await press("Desktop options");
      await expect
        .element(
          page.getByText(
            supported
              ? "Bitrate ceiling · Applies while viewing"
              : "Bitrate ceiling · Reconnects this view",
          ),
        )
        .toBeVisible();
      await press("Up to 8 Mbps");
      await vi.waitFor(() =>
        expect(useDesktopQualityPreferences.getState().byHost.host?.bitrateKbps).toBe(8_000),
      );
      expect(fixture.updateBitrate).toHaveBeenCalledTimes(supported ? 1 : 0);
      expect(fixture.open).toHaveBeenCalledTimes(supported ? 1 : 2);
      if (supported) {
        expect(fixture.stop).not.toHaveBeenCalled();
        await press("Desktop options");
        await press("Reconnect");
        await vi.waitFor(() => expect(fixture.open).toHaveBeenCalledTimes(2));
        expect(fixture.open.mock.calls[1]?.[0]).toMatchObject({ maxBitrateKbps: 8_000 });
        await pageMessage({ type: "ready" });
        await press("Second screen");
        await vi.waitFor(() => expect(fixture.open).toHaveBeenCalledTimes(3));
        expect(fixture.open.mock.calls[2]?.[0]).toMatchObject({
          screenId: screens[1]!.id,
          maxBitrateKbps: 8_000,
        });
      }
      expect(fixture.input).not.toHaveBeenCalled();
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test.each(["dark", "light"])(
  "phone compact overlay remains in fullscreen with %s theme",
  async (theme) => {
    await page.viewport(320, 720);
    themeState.dark = theme === "dark";
    await render();
    try {
      await press("Start viewing");
      await pageMessage({ type: "ready" });
      expect(page.getByTestId("desktop-compact-performance").query()).toBeNull();
      await press("Desktop options");
      await press("Compact performance overlay");
      await expect
        .element(page.getByTestId("desktop-compact-performance"))
        .toHaveTextContent("Performance data unavailable");
      await pageMessage({
        type: "stats",
        report: [
          {
            type: "inbound-rtp",
            kind: "video",
            streamKey: 1,
            framesPerSecond: 60,
            roundTripTimeMs: 12,
            packetsReceived: 100,
            packetsLost: 0,
          },
        ],
      });
      await expect
        .element(page.getByTestId("desktop-compact-performance"))
        .toHaveTextContent(/60 fps decode/);
      await press("Full screen");
      await expect.element(page.getByTestId("desktop-compact-performance")).toBeVisible();
      expect(fixture.open).toHaveBeenCalledTimes(1);
      expect(fixture.stop).not.toHaveBeenCalled();
      expect(fixture.input).not.toHaveBeenCalled();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
      await vi.waitFor(
        () => expect(page.getByText(/Swipe inward from either edge/).query()).toBeNull(),
        { timeout: 4_500 },
      );
      await page.screenshot({
        path: `../../../../../../../output/starwire-features-20261023/phone-compact-${theme}-320.png`,
      });
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test("phone trackpad sensitivity updates the existing page and keeps capture and scroll", async () => {
  await prepareLiveControl();
  try {
    const opens = fixture.open.mock.calls.length;
    await press("Desktop options");
    await press("Use touchscreen as a virtual trackpad");
    await press("Desktop options");
    await press("Faster");
    expect(useDesktopQualityPreferences.getState().viewingByHost.host?.trackpadSensitivity).toBe(
      "faster",
    );
    expect(
      fixture.injected.some((script) => script.includes("ambleSetDesktopTrackpadSensitivity(1.5)")),
    ).toBe(true);
    expect(fixture.open).toHaveBeenCalledTimes(opens);
    expect(fixture.stop).toHaveBeenCalledTimes(opens - 1);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("phone input options map page and scroll-button input without restarting the stream", async () => {
  await prepareLiveControl();
  try {
    const opens = fixture.open.mock.calls.length;
    await press("Desktop options");
    await press("Swap left and right mouse buttons");
    await press("Desktop options");
    await press("Reverse mouse scrolling direction");
    fixture.input.mockClear();
    const pointer = { kind: "pointer", x: 8000, y: 8000, button: "left", space: "normalized" };
    await pageMessage({ type: "input", event: { ...pointer, down: true } });
    await pageMessage({ type: "input", event: { ...pointer, down: false } });
    await pageMessage({ type: "input", event: { kind: "scroll", dx: 2, dy: -1 } });
    expect(fixture.input.mock.calls.map((call) => call[1])).toEqual([
      { ...pointer, button: "right", down: true },
      { ...pointer, button: "right", down: false },
      { kind: "scroll", dx: -2, dy: 1 },
    ]);
    await press("Scroll up");
    expect(fixture.input.mock.calls.at(-1)?.[1]).toEqual({ kind: "scroll", dx: 0, dy: -3 });
    expect(fixture.open).toHaveBeenCalledTimes(opens);
    await press("Desktop options");
    await expect
      .element(
        page.getByRole("menuitem", { name: "Reverse mouse scrolling direction", exact: true }),
      )
      .toHaveAttribute("aria-checked", "true");
    await page.screenshot({
      path: "../../../../../../../output/remote-desktop-input-20261017/native-options-390.png",
    });
    await press("Desktop options");
    await act(async () =>
      root.render(
        <DesktopViewer serverId="host" title="Computer" active={false} onStop={stopViewer} />,
      ),
    );
    fixture.input.mockClear();
    await pageMessage({ type: "input", event: { ...pointer, down: true } });
    expect(fixture.input).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test.each([undefined, false, true])(
  "native clipboard menu requires session capability (%s)",
  async (capability) => {
    fixture.clipboardCapability = capability;
    // New viewers take control, so a view-only host is what leaves sending unavailable.
    fixture.status.mockResolvedValue({
      availability: {
        available: true,
        protocol: "native",
        grant: "desktop-view",
        screens: [{ id: "screen", label: "Display", width: 1280, height: 720 }],
      },
    });
    await render();
    try {
      await press("Start viewing");
      await pageMessage({ type: "ready" });
      await press("Desktop options");
      expect(document.body.textContent?.includes("Copy computer clipboard")).toBe(
        capability === true,
      );
      expect(fixture.localClipboardRead).not.toHaveBeenCalled();
      expect(fixture.remoteClipboardRead).not.toHaveBeenCalled();
      if (capability === true) {
        await expect
          .element(page.getByRole("menuitem", { name: "Send device clipboard" }))
          .toBeDisabled();
        await press("Copy computer clipboard");
        await vi.waitFor(() =>
          expect(fixture.localClipboardWrite).toHaveBeenCalledWith("computer clipboard"),
        );
        expect(fixture.remoteClipboardRead).toHaveBeenCalledWith("desktop-1");
      }
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test("clipboard pending survives menu dismissal without duplicate sends and retains drafts", async () => {
  fixture.clipboardCapability = true;
  let resolveRead!: (text: string) => void;
  fixture.localClipboardRead.mockImplementation(
    () =>
      new Promise<string>((resolve) => {
        resolveRead = resolve;
      }),
  );
  await prepareLiveControl();
  try {
    await act(async () => fixture.editor?.onChangeText?.("retained editor draft"));
    await press("Desktop options");
    await press("Send device clipboard");
    await press("Desktop options");
    await expect
      .element(page.getByRole("menuitem", { name: "Send device clipboard" }))
      .toBeDisabled();
    await act(async () => resolveRead("clipboard text"));
    await vi.waitFor(() =>
      expect(fixture.remoteClipboardWrite).toHaveBeenCalledWith("desktop-1", "clipboard text"),
    );
    expect(fixture.localClipboardRead).toHaveBeenCalledOnce();
    expect(container.textContent).toContain("Paste it in the remote app");
    await press("Reconnect");
    await pageMessage({ type: "ready" });
    expect(fixture.editor?.initialValue).toBe("retained editor draft");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test.each(["hidden", "reconnect", "revoked"])(
  "late clipboard reads cannot dispatch after %s",
  async (change) => {
    fixture.clipboardCapability = true;
    let resolveRead!: (text: string) => void;
    fixture.localClipboardRead.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveRead = resolve;
        }),
    );
    await prepareLiveControl();
    try {
      await press("Desktop options");
      await press("Send device clipboard");
      if (change === "hidden")
        await act(async () =>
          root.render(
            <DesktopViewer serverId="host" title="Computer" active={false} onStop={stopViewer} />,
          ),
        );
      else if (change === "reconnect") {
        await press("Desktop options");
        await press("Reconnect");
      } else
        await act(async () =>
          fixture.handlers.get("stream.desktop.ended")?.({
            payload: { sessionId: "desktop-1", code: "STREAM_REVOKED" },
          }),
        );
      await act(async () => resolveRead("late clipboard text"));
      expect(fixture.remoteClipboardWrite).not.toHaveBeenCalled();
      expect(container.textContent).not.toContain("Text sent to the computer clipboard");
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test("clipboard local permission failure cannot write remotely", async () => {
  fixture.clipboardCapability = true;
  fixture.localClipboardRead.mockRejectedValue(new Error("clipboard denied"));
  await prepareLiveControl();
  try {
    await press("Desktop options");
    await press("Send device clipboard");
    await vi.waitFor(() => expect(container.textContent).toContain("Clipboard permission denied"));
    expect(fixture.remoteClipboardWrite).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("trackpad commands use current active page, monotonic revisions and retain draft", async () => {
  fixture.clipboardCapability = true;
  fixture.status.mockResolvedValue({
    availability: { available: true, protocol: "native", screens, quality: motionQuality },
  });
  await prepareLiveControl();
  try {
    const opened = fixture.open.mock.calls.length;
    await expect.element(page.getByTestId("desktop-trackpad")).not.toBeInTheDocument();
    await act(async () => fixture.editor?.onChangeText?.("trackpad draft"));
    await press("Desktop options");
    await press("Use touchscreen as a virtual trackpad");
    expect(fixture.injected.at(-1)).toMatch(/ambleSetDesktopPointerMode\("trackpad", \d+\)/);
    await expect.element(page.getByTestId("desktop-trackpad-surface")).toBeVisible();
    await press("Click");
    expect(fixture.injected.at(-1)).toContain("ambleDesktopTrackpadClick()");
    await press("Right-click");
    expect(fixture.injected.at(-1)).toContain("ambleDesktopTrackpadRightClick()");
    await press("Hold to drag");
    expect(fixture.injected.at(-1)).toContain("ambleSetDesktopTrackpadDragging(true)");
    await press("Release drag");
    expect(fixture.injected.at(-1)).toContain("ambleSetDesktopTrackpadDragging(false)");
    await press("Desktop options");
    await press("Direct touch");
    await expect.element(page.getByTestId("desktop-trackpad")).not.toBeInTheDocument();
    expect(fixture.injected.at(-1)).toMatch(/ambleSetDesktopPointerMode\("direct", \d+\)/);
    await press("Desktop options");
    await press("Use touchscreen as a virtual trackpad");
    await expect.element(page.getByTestId("desktop-trackpad-surface")).toBeVisible();
    for (const width of [390, 1280]) {
      await page.viewport(width, 844);
      await page.screenshot({
        path: `../../../../.vitest-screenshots/rd-trackpad-audio-20261011/trackpad-native-${width}.png`,
      });
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    }
    await press("Desktop options");
    for (const width of [390, 1280]) {
      await page.viewport(width, 844);
      await expect
        .element(page.getByRole("menuitem", { name: "Send device clipboard" }))
        .toBeVisible();
      await new Promise((resolve) => setTimeout(resolve, 400));
      await page.screenshot({
        path: `../../../../.vitest-screenshots/receiving-rd-20261009/native-actions-${width}.png`,
      });
    }
    await press("Desktop options");
    expect(fixture.open).toHaveBeenCalledTimes(opened);
    const retiredLoad = fixture.props?.onLoadEnd;
    await press("Desktop options");
    await press("Reconnect");
    const count = fixture.injected.length;
    await act(async () => retiredLoad?.());
    expect(fixture.injected).toHaveLength(count);
    await pageMessage({ type: "ready" });
    await act(async () => fixture.props?.onLoadEnd?.());
    expect(fixture.editor?.initialValue).toBe("trackpad draft");
    await act(async () =>
      root.render(
        <DesktopViewer serverId="host" title="Computer" active={false} onStop={stopViewer} />,
      ),
    );
    await expect.element(page.getByRole("button", { name: "Right-click" })).toBeDisabled();
    const modes = fixture.injected
      .filter((script) => script.includes("ambleSetDesktopPointerMode("))
      .map((script) => Number(script.match(/, (\d+)\)/)?.[1]));
    expect(modes.every((value, index) => index === 0 || value > modes[index - 1]!)).toBe(true);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("connection report is explicit, sanitized and drops retired-page feedback", async () => {
  await render(undefined, "Private host label and SDP");
  try {
    await press("Start viewing");
    await pageMessage({ type: "ready" });
    await pageMessage({ type: "state", state: "connected" });
    await pageMessage({
      type: "stats",
      report: [
        {
          type: "inbound-rtp",
          kind: "video",
          streamKey: 1,
          framesPerSecond: 58,
          frameWidth: 1920,
          frameHeight: 1080,
          route: "relay",
          codec: "h264",
          decoder: "hardware",
          encoder: "software",
        },
      ],
    });
    expect(fixture.localClipboardWrite).not.toHaveBeenCalled();
    await press("Desktop options");
    await press("Copy connection report");
    await vi.waitFor(() => expect(fixture.localClipboardWrite).toHaveBeenCalledOnce());
    const report = fixture.localClipboardWrite.mock.calls[0]?.[0] as string;
    expect(JSON.parse(report)).toMatchObject({
      kind: "amble-desktop-connection",
      protocol: "native",
      status: "live",
      measurements: {
        availability: "measured",
        decodedFps: 58,
        width: 1920,
        height: 1080,
        route: "relay",
        codec: "h264",
        clientDecoder: "hardware",
      },
    });
    for (const phase of ["session-opened", "decoded-frame", "peer-connected"])
      expect(report).toContain(phase);
    expect(report).not.toMatch(/Private host|join-token|turn:|credential|SDP|clipboard draft/);
    expect(report).not.toContain('"encoder"');
    let finishCopy!: () => void;
    fixture.localClipboardWrite.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishCopy = resolve;
        }),
    );
    await press("Desktop options");
    await press("Copy connection report");
    await press("Desktop options");
    await press("Reconnect");
    await act(async () => finishCopy());
    expect(container.textContent).not.toContain("Connection report copied");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("a retired pending report cannot block or unlock a successor report", async () => {
  const completions: (() => void)[] = [];
  fixture.localClipboardWrite.mockImplementation(
    () => new Promise<void>((resolve) => completions.push(resolve)),
  );
  await render();
  try {
    await press("Start viewing");
    await pageMessage({ type: "ready" });
    await press("Desktop options");
    await press("Copy connection report");
    expect(fixture.localClipboardWrite).toHaveBeenCalledTimes(1);
    await press("Desktop options");
    await press("Reconnect");
    await press("Desktop options");
    await press("Copy connection report");
    expect(fixture.localClipboardWrite).toHaveBeenCalledTimes(2);
    await act(async () => completions[0]?.());
    expect(container.textContent).not.toContain("Connection report copied");
    await press("Desktop options");
    await expect
      .element(page.getByRole("menuitem", { name: "Copy connection report" }))
      .toBeDisabled();
    await act(async () => {
      void fixture.reportCallback?.();
    });
    expect(fixture.localClipboardWrite).toHaveBeenCalledTimes(2);
    await act(async () => completions[1]?.());
    await expect
      .element(page.getByRole("menuitem", { name: "Copy connection report" }))
      .not.toBeDisabled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test.each(["hidden", "background"])(
  "stale report callback performs no local write when %s",
  async (visibility) => {
    let background!: (state: "active" | "background") => void;
    const subscription = vi
      .spyOn(AppState, "addEventListener")
      .mockImplementation((_type, callback) => {
        background = callback;
        return { remove: () => {} };
      });
    await render();
    try {
      await press("Start viewing");
      await pageMessage({ type: "ready" });
      await press("Desktop options");
      const stale = fixture.reportCallback;
      if (visibility === "hidden")
        await act(async () =>
          root.render(
            <DesktopViewer serverId="host" title="Computer" active={false} onStop={stopViewer} />,
          ),
        );
      else await act(async () => background("background"));
      await act(async () => stale?.());
      expect(fixture.localClipboardWrite).not.toHaveBeenCalled();
    } finally {
      await act(async () => root.unmount());
      container.remove();
      subscription.mockRestore();
    }
  },
);

test("successor offline report contains no prior session metrics or phases", async () => {
  await render();
  try {
    await press("Start viewing");
    await pageMessage({ type: "ready" });
    await pageMessage({ type: "state", state: "connected" });
    await pageMessage({
      type: "stats",
      report: [
        {
          type: "inbound-rtp",
          kind: "video",
          streamKey: 1,
          framesPerSecond: 58,
          frameWidth: 1920,
          frameHeight: 1080,
          route: "relay",
        },
      ],
    });
    fixture.connected = false;
    await act(async () =>
      root.render(<DesktopViewer serverId="host" title="Computer" onStop={stopViewer} />),
    );
    await press("Desktop options");
    await press("Copy connection report");
    await vi.waitFor(() => expect(fixture.localClipboardWrite).toHaveBeenCalledOnce());
    const report = JSON.parse(fixture.localClipboardWrite.mock.calls[0]?.[0] as string);
    expect(report).toMatchObject({
      status: "ended",
      measurements: { availability: "unavailable" },
      phases: [],
    });
    expect(report.measurements).not.toHaveProperty("decodedFps");
    expect(report.measurements).not.toHaveProperty("width");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("render-before-cleanup report uses the new owner without previous measurements or phases", async () => {
  await render();
  try {
    await press("Start viewing");
    await pageMessage({ type: "ready" });
    await pageMessage({ type: "state", state: "connected" });
    await pageMessage({
      type: "stats",
      report: [
        {
          type: "inbound-rtp",
          kind: "video",
          streamKey: 1,
          framesPerSecond: 58,
          frameWidth: 1920,
          frameHeight: 1080,
        },
      ],
    });
    await press("Desktop options");
    // Invoke the explicit action in layout, before viewer passive cleanup can clear old metrics.
    fixture.reportInLayout = true;
    await act(async () =>
      root.render(<DesktopViewer serverId="successor" title="Successor" onStop={stopViewer} />),
    );
    expect(fixture.localClipboardWrite).toHaveBeenCalledOnce();
    const report = JSON.parse(fixture.localClipboardWrite.mock.calls[0]?.[0] as string);
    expect(report).toMatchObject({
      status: "connecting",
      measurements: { availability: "unavailable" },
      phases: [],
    });
    expect(report.measurements).not.toHaveProperty("decodedFps");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test.each(["hidden", "background"])(
  "report clipboard completion while %s gives no success feedback",
  async (visibility) => {
    let background!: (state: "active" | "background") => void;
    const subscription = vi
      .spyOn(AppState, "addEventListener")
      .mockImplementation((_type, callback) => {
        background = callback;
        return { remove: () => {} };
      });
    let complete!: () => void;
    fixture.localClipboardWrite.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          complete = resolve;
        }),
    );
    await render();
    try {
      await press("Start viewing");
      await pageMessage({ type: "ready" });
      await press("Desktop options");
      await press("Copy connection report");
      if (visibility === "hidden")
        await act(async () =>
          root.render(
            <DesktopViewer serverId="host" title="Computer" active={false} onStop={stopViewer} />,
          ),
        );
      else await act(async () => background("background"));
      await act(async () => complete());
      expect(container.textContent).not.toContain("Connection report copied");
    } finally {
      await act(async () => root.unmount());
      container.remove();
      subscription.mockRestore();
    }
  },
);

test("embedded viewer omits top and bottom safe-area insets while standalone viewer keeps them", async () => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        <SafeAreaInsetsContext.Provider value={SAFE_AREA_INSETS}>
          <DesktopViewer serverId="host" title="Computer" embedded onStop={stopViewer} />
        </SafeAreaInsetsContext.Provider>,
      ),
    );
    const viewer = page.getByTestId("whole-desktop-native-viewer").element() as HTMLElement;
    expect(parseFloat(getComputedStyle(viewer).paddingTop)).toBe(0);
    expect(parseFloat(getComputedStyle(viewer).paddingBottom)).toBe(0);

    await act(async () =>
      root.render(
        <SafeAreaInsetsContext.Provider value={SAFE_AREA_INSETS}>
          <DesktopViewer serverId="host" title="Computer" onStop={stopViewer} />
        </SafeAreaInsetsContext.Provider>,
      ),
    );
    expect(parseFloat(getComputedStyle(viewer).paddingTop)).toBe(59);
    expect(parseFloat(getComputedStyle(viewer).paddingBottom)).toBe(34);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

describe("docked key bar", () => {
  beforeEach(() => {
    fixture.pointer = { finePointer: true, touchScreen: false };
    useKeyBarPreference.setState({ hiddenByHost: {} });
  });
  const keyEvents = (session = "text-session") =>
    fixture.input.mock.calls
      .filter(([id]) => id === session)
      .map(([, event]) => `${event.key}:${event.down ? "down" : "up"}`);
  const barButton = (name: string) => page.getByRole("button", { name, exact: true });
  const tap = async (name: string) => {
    const node = barButton(name).element() as HTMLElement;
    await act(async () => node.click());
  };
  async function openWithKeyBar(width = 390) {
    await page.viewport(width, 844);
    const { i18n } = await import("@/i18n/i18next");
    await i18n.changeLanguage("en");
    await openControlWithText();
    await press("Desktop options");
    await press("Show keyboard tools");
    await expect.element(page.getByTestId("desktop-key-bar")).toBeVisible();
    fixture.input.mockClear();
  }
  async function leave() {
    await act(async () => root.unmount());
    container.remove();
    await page.viewport(1280, 844);
  }

  test("is off until keyboard tools are shown, then docks under the video without covering it", async () => {
    await page.viewport(390, 844);
    await openControlWithText();
    try {
      expect(page.getByTestId("desktop-key-bar").query()).toBeNull();
      await press("Desktop options");
      await press("Show keyboard tools");
      const bar = page.getByTestId("desktop-key-bar").element().getBoundingClientRect();
      const video = page.getByTestId("desktop-webview").element().getBoundingClientRect();
      expect(bar.top).toBeGreaterThanOrEqual(video.bottom);
      expect(bar.bottom).toBeLessThanOrEqual(window.innerHeight);
      expect(bar.left).toBeGreaterThanOrEqual(0);
      expect(bar.right).toBeLessThanOrEqual(window.innerWidth);
      expect(page.getByTestId("desktop-key-bar-keys").element().scrollWidth).toBeLessThanOrEqual(
        window.innerWidth,
      );
      for (const name of [
        "Escape",
        "Tab",
        "Ctrl",
        "Up arrow",
        "Shift",
        "Meta",
        "Show keyboard",
        "Alt",
        "Paste on the computer",
        "Left arrow",
        "Down arrow",
        "Right arrow",
        "Enter",
        "Keyboard tools",
      ])
        await expect.element(barButton(name)).toBeVisible();
      // The Keyboard tools button the bar replaces is not shown twice.
      expect(
        page.getByRole("button", { name: "Keyboard tools", exact: true }).elements(),
      ).toHaveLength(1);
      await page.screenshot({
        path: "../../../../../../../output/remote-desktop-key-bar-20261206/phone-390.png",
      });
    } finally {
      await leave();
    }
  });

  test("sends keys and sticky modifiers through the keyboard controller and clears them", async () => {
    await openWithKeyBar();
    try {
      await tap("Ctrl");
      expect(barButton("Ctrl").element().getAttribute("aria-selected")).toBe("true");
      await expect
        .element(page.getByTestId("desktop-key-bar-pending"))
        .toHaveTextContent("Next key: Ctrl");
      expect(fixture.input).not.toHaveBeenCalled();
      await tap("Up arrow");
      expect(keyEvents()).toEqual(["Control:down", "ArrowUp:down", "ArrowUp:up", "Control:up"]);
      expect(barButton("Ctrl").element().getAttribute("aria-selected")).toBe("false");
      fixture.input.mockClear();
      await tap("Tab");
      expect(keyEvents()).toEqual(["Tab:down", "Tab:up"]);
      fixture.input.mockClear();
      await tap("Meta");
      await tap("Shift");
      await tap("Enter");
      expect(keyEvents()).toEqual([
        "Shift:down",
        "Meta:down",
        "Enter:down",
        "Enter:up",
        "Meta:up",
        "Shift:up",
      ]);
      fixture.input.mockClear();
      await tap("Escape");
      await tap("Left arrow");
      expect(keyEvents()).toEqual(["Escape:down", "Escape:up", "ArrowLeft:down", "ArrowLeft:up"]);
      // Direct text, scroll and pointer stay with their existing owners.
      expect(fixture.input.mock.calls.every(([, event]) => event.kind === "key")).toBe(true);
    } finally {
      await leave();
    }
  });

  test("Paste asks the computer to paste its own clipboard, with Meta when chosen", async () => {
    await openWithKeyBar();
    try {
      await tap("Paste on the computer");
      expect(keyEvents()).toEqual(["Control:down", "v:down", "v:up", "Control:up"]);
      fixture.input.mockClear();
      await tap("Meta");
      await tap("Paste on the computer");
      expect(keyEvents()).toEqual(["Meta:down", "v:down", "v:up", "Meta:up"]);
      expect(fixture.localClipboardRead).not.toHaveBeenCalled();
      expect(fixture.remoteClipboardWrite).not.toHaveBeenCalled();
    } finally {
      await leave();
    }
  });

  test("the keyboard key raises and lowers the system keyboard through the existing draft field", async () => {
    await openWithKeyBar();
    try {
      await tap("Show keyboard");
      expect(fixture.focusEditor).toHaveBeenCalledTimes(1);
      expect(fixture.input).not.toHaveBeenCalled();
      fixture.editorFocused = true;
      await tap("Show keyboard");
      expect(fixture.blurEditor).toHaveBeenCalled();
    } finally {
      await leave();
    }
  });

  test("Keyboard tools opens the sheet for the long tail and the bar returns on close", async () => {
    await openWithKeyBar();
    try {
      await tap("Ctrl");
      await tap("Keyboard tools");
      // A modifier chosen on the bar is released rather than carried into the sheet.
      expect(fixture.input).not.toHaveBeenCalled();
      expect(page.getByTestId("desktop-key-bar").query()).toBeNull();
      await expect.element(barButton("Function keys")).toBeVisible();
      await press("Function keys");
      await press("F5");
      expect(keyEvents()).toEqual(["F5:down", "F5:up"]);
      await page.getByRole("button", { name: "Close", exact: true }).click();
      await expect.element(page.getByTestId("desktop-key-bar")).toBeVisible();
      // The sheet has its own Ctrl shortcut choice, so wait for it to leave first.
      await expect
        .poll(() => page.getByTestId("desktop-keyboard-tools-content").query())
        .toBeNull();
      expect(barButton("Ctrl").element().getAttribute("aria-selected")).toBe("false");
    } finally {
      await leave();
    }
  });

  test("view only, host view-only and leaving control show no bar and send nothing", async () => {
    await openWithKeyBar();
    try {
      await press("View only");
      expect(page.getByTestId("desktop-key-bar").query()).toBeNull();
      expect(fixture.input).not.toHaveBeenCalled();
      await press("Take control");
      await pageMessage({ type: "ready" });
      await expect.element(page.getByTestId("desktop-key-bar")).toBeVisible();
    } finally {
      await leave();
    }
    fixture.status.mockResolvedValue({
      availability: {
        available: true,
        protocol: "native",
        grant: "desktop-view",
        screens: [{ id: "screen", label: "Display", width: 1280, height: 720 }],
      },
    });
    await page.viewport(390, 844);
    // Count only this view-only session's attachment.
    fixture.attach.mockClear();
    await render();
    try {
      await press("Start viewing");
      await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledOnce());
      await pageMessage({ type: "ready" });
      // The options exist only once viewing starts. The opt-in above is still saved, so the
      // missing bar below is the host being view only and not the tools being switched off.
      await press("Desktop options");
      await expect
        .element(page.getByRole("menuitem", { name: "Show keyboard tools", exact: true }))
        .toHaveAttribute("aria-checked", "true");
      await press("Desktop options");
      expect(page.getByTestId("desktop-key-bar").query()).toBeNull();
      expect(page.getByRole("button", { name: "Keyboard tools", exact: true }).query()).toBeNull();
      expect(fixture.input).not.toHaveBeenCalled();
    } finally {
      await leave();
    }
  });

  test("is hidden in full screen, which keeps only its exit edge, and returns after exit", async () => {
    await openWithKeyBar();
    try {
      await press("Full screen");
      expect(page.getByTestId("desktop-key-bar").query()).toBeNull();
      const visibleButtons = [...container.querySelectorAll<HTMLElement>("button")].filter(
        (node) => node.getClientRects().length > 0,
      );
      expect(visibleButtons).toEqual([page.getByTestId("desktop-fullscreen-left-edge").element()]);
      const media = page.getByTestId("desktop-webview").element();
      await fullscreenSwipe(media, 120, 240);
      await fullscreenSwipe(page.getByTestId("desktop-fullscreen-left-edge").element(), 12, 130);
      await expect.element(page.getByTestId("desktop-key-bar")).toBeVisible();
      expect(fixture.input).not.toHaveBeenCalled();
    } finally {
      await leave();
    }
  });

  test.each([320, 390, 820])("fits %i px without clipping its keys", async (width) => {
    await openWithKeyBar(width);
    try {
      const keys = page.getByTestId("desktop-key-bar-keys").element() as HTMLElement;
      expect(keys.scrollWidth).toBeLessThanOrEqual(keys.clientWidth + 1);
      for (const button of keys.querySelectorAll("button")) {
        const rect = button.getBoundingClientRect();
        expect(rect.left).toBeGreaterThanOrEqual(-1);
        expect(rect.right).toBeLessThanOrEqual(window.innerWidth + 1);
        expect(rect.height).toBeGreaterThanOrEqual(34);
        expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth + 1);
      }
      await page.screenshot({
        path: `../../../../../../../output/remote-desktop-key-bar-20261206/phone-${width}-keys.png`,
      });
    } finally {
      await leave();
    }
  });
  test("is on by default on a touch device with control, and the same option turns it off and on", async () => {
    fixture.pointer = { finePointer: false, touchScreen: true };
    await page.viewport(390, 844);
    await openControlWithText();
    try {
      await expect.element(page.getByTestId("desktop-key-bar")).toBeVisible();
      expect(useDesktopQualityPreferences.getState().viewingByHost.host).toBeUndefined();
      await press("Desktop options");
      await press("Show keyboard tools");
      expect(page.getByTestId("desktop-key-bar").query()).toBeNull();
      expect(useKeyBarPreference.getState().hiddenByHost).toEqual({ host: true });
      // The opt-in saved for wide layouts is not what turned it off.
      expect(useDesktopQualityPreferences.getState().viewingByHost.host).toBeUndefined();
      await press("Desktop options");
      await press("Show keyboard tools");
      await expect.element(page.getByTestId("desktop-key-bar")).toBeVisible();
      expect(useKeyBarPreference.getState().hiddenByHost).toEqual({});
      fixture.input.mockClear();
      await tap("Tab");
      expect(keyEvents()).toEqual(["Tab:down", "Tab:up"]);
    } finally {
      await leave();
    }
  });

  test("a touch device that is view only shows no bar even though it is on by default", async () => {
    fixture.pointer = { finePointer: false, touchScreen: true };
    fixture.status.mockResolvedValue({
      availability: {
        available: true,
        protocol: "native",
        grant: "desktop-view",
        screens: [{ id: "screen", label: "Display", width: 1280, height: 720 }],
      },
    });
    await page.viewport(390, 844);
    await render();
    try {
      await press("Start viewing");
      await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalledOnce());
      await pageMessage({ type: "ready" });
      expect(page.getByTestId("desktop-key-bar").query()).toBeNull();
      expect(fixture.input).not.toHaveBeenCalled();
    } finally {
      await leave();
    }
  });

  test("a Mac computer pastes with Command and the bar says it pastes on the computer", async () => {
    fixture.pointer = { finePointer: false, touchScreen: true };
    await page.viewport(390, 844);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRegistriesRoot(container);
    fixture.open.mockResolvedValue({
      result: {
        status: "opened",
        session: {
          sessionId: "text-session",
          protocol: "native",
          grant: "desktop-control",
          transport: "join-token",
        },
      },
    });
    await act(async () =>
      root.render(
        <DesktopViewer serverId="host" title="Mac" onStop={stopViewer} hostPlatform="macos" />,
      ),
    );
    try {
      await press("Start viewing");
      await vi.waitFor(() => expect(fixture.attach).toHaveBeenCalled());
      await pageMessage({ type: "ready" });
      await expect.element(page.getByTestId("desktop-key-bar")).toBeVisible();
      fixture.input.mockClear();
      await tap("Paste on the computer");
      expect(keyEvents()).toEqual(["Meta:down", "v:down", "v:up", "Meta:up"]);
    } finally {
      await leave();
    }
  });
});

describe("phone viewer switches", () => {
  const apps = [
    { sourceId: "notes", kind: "window", title: "Notes", launchAvailable: true },
    { sourceId: "mail", kind: "window", title: "Mail", launchAvailable: true },
    { sourceId: "sheet", kind: "window", title: "Sheets", launchAvailable: false },
  ];
  async function open(width = 390) {
    fixture.pointer = { finePointer: false, touchScreen: true };
    useKeyBarPreference.setState({ hiddenByHost: {} });
    await page.viewport(width, 844);
    const { i18n } = await import("@/i18n/i18next");
    await i18n.changeLanguage("en");
    await openControlWithText();
    await act(async () => fixture.props?.onLoadEnd?.());
  }
  async function leave() {
    await act(async () => root.unmount());
    container.remove();
    await page.viewport(1280, 844);
  }
  const labelled = (name: string) => page.getByRole("button", { name, exact: true });
  const keyEvents = () =>
    fixture.input.mock.calls
      .filter(([id]) => id === "text-session")
      .map(([, event]) => `${event.key}:${event.down ? "down" : "up"}`);

  test("the app row shows nothing without Quick Access apps", async () => {
    await open();
    try {
      await vi.waitFor(() => expect(fixture.listApps).toHaveBeenCalled());
      expect(page.getByTestId("desktop-app-row").query()).toBeNull();
    } finally {
      await leave();
    }
  });

  test("the app row is on by default with apps, in saved order, and one tap switches", async () => {
    fixture.listApps.mockResolvedValue({ sources: apps });
    await open();
    try {
      await expect.element(page.getByTestId("desktop-app-row")).toBeVisible();
      const items = Array.from(
        document.querySelectorAll<HTMLElement>("[data-testid^='desktop-app-row-']"),
      )
        .filter((node) => node.getAttribute("data-testid") !== "desktop-app-row")
        .map((node) => node.getAttribute("data-testid"));
      expect(items).toEqual([
        "desktop-app-row-notes",
        "desktop-app-row-mail",
        "desktop-app-row-sheet",
      ]);
      await expect.element(labelled("Sheets can't be started from here")).toBeVisible();
      await act(async () => (labelled("Switch to Mail").element() as HTMLElement).click());
      expect(fixture.launchApp).toHaveBeenCalledTimes(1);
      expect(fixture.launchApp).toHaveBeenCalledWith("mail");
      // A switch is a launch request only: no new input, session or pointer traffic.
      expect(fixture.input).not.toHaveBeenCalled();
    } finally {
      await leave();
    }
  });

  test("turning the app row off removes it and asks the computer for nothing", async () => {
    fixture.device.remoteDesktopAppRow = false;
    fixture.listApps.mockResolvedValue({ sources: apps });
    await open();
    try {
      await vi.waitFor(() => expect(fixture.status).toHaveBeenCalled());
      expect(page.getByTestId("desktop-app-row").query()).toBeNull();
      expect(fixture.listApps).not.toHaveBeenCalled();
    } finally {
      await leave();
    }
  });

  test("the one-surface keyboard is off by default: today's key bar and trackpad stay as they were", async () => {
    await open();
    try {
      await expect.element(page.getByTestId("desktop-key-bar")).toBeVisible();
      expect(page.getByTestId("desktop-one-surface").query()).toBeNull();
      // The page keeps the saved pointer mode; nothing here switches it to the trackpad.
      expect(fixture.injected.some((script) => script.includes('PointerMode("trackpad"'))).toBe(
        false,
      );
      expect(fixture.injected.some((script) => script.includes('PointerMode("direct"'))).toBe(true);
      await press("Desktop options");
      await press("Use touchscreen as a virtual trackpad");
      await expect.element(page.getByTestId("desktop-trackpad-surface")).toBeVisible();
      expect(fixture.injected.at(-1)).toMatch(/ambleSetDesktopPointerMode\("trackpad", \d+\)/);
    } finally {
      await leave();
    }
  });

  test("with the one-surface keyboard on, one surface replaces the pad and key bar and the page points as a trackpad", async () => {
    fixture.device.remoteDesktopOneSurfaceKeyboard = true;
    await open();
    try {
      await expect.element(page.getByTestId("desktop-one-surface")).toBeVisible();
      expect(page.getByTestId("desktop-key-bar").query()).toBeNull();
      expect(page.getByTestId("desktop-trackpad").query()).toBeNull();
      const switchedToTrackpad = (script: string) =>
        /ambleSetDesktopPointerMode\("trackpad", \d+\)/.test(script);
      await vi.waitFor(() => expect(fixture.injected.some(switchedToTrackpad)).toBe(true));
      for (const id of [
        "surface-key-q",
        "surface-key-space",
        "surface-key-shift",
        "surface-key-tools",
      ])
        await expect.element(page.getByTestId(id)).toBeVisible();
      const surface = page.getByTestId("desktop-one-surface").element().getBoundingClientRect();
      expect(surface.left).toBeGreaterThanOrEqual(0);
      expect(surface.right).toBeLessThanOrEqual(390);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
      // Typing never touches the pointer.
      expect(keyEvents()).toEqual([]);
    } finally {
      await leave();
    }
  });

  test("acceleration alone changes nothing visible", async () => {
    fixture.device.remoteDesktopPointerAcceleration = true;
    await open();
    try {
      await expect.element(page.getByTestId("desktop-key-bar")).toBeVisible();
      expect(page.getByTestId("desktop-one-surface").query()).toBeNull();
    } finally {
      await leave();
    }
  });
});
