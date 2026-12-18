import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { HostedSharedNativeViewer } from "./hosted-native-viewer";
import SharedAppRoute from "@/app/shared-app";
import type { AppStreamClient } from "./browser-channel";
import type { NativeSimulatorChannel } from "./simulator-channel";

// No admitted HostRuntime client belongs to this private viewer fixture.
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeSnapshot: () => null,
  useHostRuntimeClient: () => null,
  useHostRuntimeIsConnected: () => false,
  useHostMutations: () => ({}),
  useHosts: () => [],
  getHostRuntimeStore: () => ({ getHosts: () => [] }),
}));
const fixture = vi.hoisted(() => ({
  mode: "dark",
  app: "native",
  local: false,
  client: null as AppStreamClient | null,
  replace: vi.fn(),
  setParams: vi.fn(),
}));
vi.mock("expo-router", () => ({
  useRouter: () => ({ replace: fixture.replace, setParams: fixture.setParams }),
  useLocalSearchParams: () => ({ app: fixture.app }),
  Redirect: ({ href }: { href: string }) => <div data-testid="redirect">{href}</div>,
}));
vi.mock("@/utils/app-stream-client.web", () => ({ getAppStreamClient: () => fixture.client }));
vi.mock("@/utils/local-preview-origin", () => ({ isLocalPreviewHost: () => fixture.local }));
vi.mock("@/features/mobile-viewer/client-preview/hosted/index", async () => ({
  HostedSharedNativeViewer: (await import("./hosted-native-viewer")).HostedSharedNativeViewer,
  AppStreamViewer: ({ connectionId }: { connectionId: string }) => (
    <div data-testid="web-stream">{connectionId}</div>
  ),
  RenderedAppViewer: (await import("./rendered-app-viewer")).RenderedAppViewer,
  SharedBuildDownloads: (await import("./shared-build-downloads")).SharedBuildDownloads,
  SharedAppAboutSheet: () => null,
  BlockedSendersSection: () => null,
}));
vi.mock("./app-stream-viewer", () => ({
  AppStreamViewer: ({ connectionId }: { connectionId: string }) => (
    <div data-testid="web-stream">{connectionId}</div>
  ),
}));
vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
}));
// Route tests retain real rendered/download session owners; only pixel transport is inert.
vi.mock("@/features/app-development/app-preview/rendered/index", () => ({
  HostedRenderedViewer: () => {
    const style = React.useMemo(() => ({ flex: 1, minHeight: 0 }), []);
    return <div data-testid="rendered-pixels" style={style} />;
  },
}));
// Real product palettes, controls and RN-web layout; device Unistyles remains separate.
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  return {
    StyleSheet: {
      create: (styles: object | ((theme: ReturnType<typeof current>) => Record<string, unknown>)) =>
        typeof styles === "function"
          ? new Proxy(
              {},
              {
                get: (_target, key) => styles(current())[String(key)],
              },
            )
          : styles,
    },
    useUnistyles: () => ({ theme: current(), rt: {} }),
    withUnistyles:
      (Component: React.ElementType) =>
      ({ uniProps, ...props }: { uniProps?: (theme: ReturnType<typeof current>) => object }) =>
        React.createElement(Component, { ...props, ...uniProps?.(current()) }),
  };
});

afterEach(() => {
  fixture.local = false;
  fixture.app = "native";
  fixture.client = null;
  vi.clearAllMocks();
});

function nativeChannel(grant: "view" | "control" = "control") {
  const canvas = document.createElement("canvas");
  canvas.width = 180;
  canvas.height = 320;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#f6f4ef";
  context.fillRect(0, 0, 180, 320);
  context.fillStyle = "#181818";
  context.font = "18px sans-serif";
  context.fillText("Native fixture", 16, 42);
  context.font = "36px sans-serif";
  context.fillText("42", 70, 166);
  const frame = fetch(canvas.toDataURL()).then(
    async (response) => new Uint8Array(await response.arrayBuffer()),
  );
  return {
    binding: {
      projectId: "project",
      workspaceId: "workspace",
      targetId: "target",
      deviceId: "device",
      sessionId: "session",
      grantId: "grant",
      generation: 1,
      grant,
    },
    viewport: { width: 180, height: 320 },
    capture: vi.fn(async () => frame),
    input: vi.fn(async () => {}),
    close: vi.fn(),
    relayed: true,
  } satisfies NativeSimulatorChannel & { relayed: boolean };
}

function client(channel = nativeChannel()) {
  return {
    openNative: vi.fn(async (_id: string, _signal: AbortSignal) => channel),
    connections: () => [
      {
        connectionId: "native",
        label: "Shared native app",
        nativePreview: {
          target: { workspaceId: "workspace", scriptName: "native" },
          scope: { projectId: "project", targetId: "target", grant: "control" as const },
        },
      },
      { connectionId: "web", label: "Web app", streamSourceId: "web-source" },
    ],
    refreshLinks: vi.fn(async () => ({ refreshed: 2, failed: 0 })),
  } as unknown as AppStreamClient;
}

async function mount(width = 320, height = 480) {
  await page.viewport(width, height);
  document.body.style.margin = "0";
  const container = document.createElement("div");
  container.style.cssText = `display:flex;width:${width}px;height:${height}px`;
  document.body.append(container);
  const root = createRoot(container);
  return {
    container,
    root,
    async close() {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

test.each([
  { width: 320, height: 480, mode: "light" },
  { width: 1200, height: 800, mode: "dark" },
])(
  "native full-screen controls and frame fit $width by $height with a long app name",
  async ({ width, height, mode }) => {
    fixture.mode = mode;
    const channel = nativeChannel();
    const nativeClient = client(channel);
    const back = vi.fn();
    const view = await mount(width, height);
    try {
      await act(async () =>
        view.root.render(
          <HostedSharedNativeViewer
            client={nativeClient}
            connectionId="native"
            title="A long shared native application name for a narrow browser"
            onBack={back}
          />,
        ),
      );
      await expect.element(page.getByTestId("simulator-frame")).toBeVisible();
      await page.getByRole("button", { name: "Show keyboard" }).click();
      const viewport = view.container
        .querySelector('[data-testid="simulator-viewport"]')!
        .getBoundingClientRect();
      expect(viewport.height).toBeGreaterThan(100);
      expect(viewport.bottom).toBeLessThanOrEqual(height);
      expect(view.container.scrollWidth).toBeLessThanOrEqual(width);
      await page.getByRole("textbox", { name: "Simulator text input" }).fill("Scoped input");
      await page.getByRole("button", { name: "Send text" }).click();
      await expect.poll(() => channel.input.mock.calls.length).toBe(1);
      expect(channel.input).toHaveBeenCalledWith({ kind: "text", text: "Scoped input" });
      await page.screenshot({
        path: `../../../../../../../output/android-desktop-preview-20261011/preview-relay-qualification46/browser-fixture-captures/hosted-native-viewer/native-preview-main-composition-20261002/hosted-native-${width}-${mode}.png`,
      });
      await page.getByRole("button", { name: "Back to your apps" }).click();
      expect(back).toHaveBeenCalledOnce();
    } finally {
      await view.close();
    }
    expect(channel.close).toHaveBeenCalled();
    const signal = vi.mocked(nativeClient.openNative).mock.calls[0]![1];
    expect(signal.aborted).toBe(true);
  },
);

test("changing the selected app cancels a pending open and closes its late channel", async () => {
  const first = nativeChannel();
  const next = nativeChannel();
  let resolve!: (channel: typeof first) => void;
  const nativeClient = client(next);
  vi.mocked(nativeClient.openNative).mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const view = await mount();
  const back = vi.fn();
  try {
    await act(async () =>
      view.root.render(
        <HostedSharedNativeViewer
          client={nativeClient}
          connectionId="first"
          title="First"
          onBack={back}
        />,
      ),
    );
    await expect.poll(() => vi.mocked(nativeClient.openNative).mock.calls.length).toBe(1);
    await act(async () =>
      view.root.render(
        <HostedSharedNativeViewer
          client={nativeClient}
          connectionId="next"
          title="Next"
          onBack={back}
        />,
      ),
    );
    await expect.element(page.getByText("connected", { exact: true })).toBeVisible();
    expect(vi.mocked(nativeClient.openNative).mock.calls[0]![1].aborted).toBe(true);
    await act(async () => resolve(first));
    expect(first.close).toHaveBeenCalledOnce();
    expect(next.close).not.toHaveBeenCalled();
  } finally {
    await view.close();
  }
});

test("view-only bindings keep input disabled and a denial clears the hosted frame", async () => {
  const channel = nativeChannel("view");
  const back = vi.fn();
  const view = await mount();
  try {
    await act(async () =>
      view.root.render(
        <HostedSharedNativeViewer
          client={client(channel)}
          connectionId="native"
          title="View only"
          onBack={back}
        />,
      ),
    );
    await expect.element(page.getByTestId("simulator-frame")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Show keyboard" })).toBeDisabled();
    const disabledSend = view.container.querySelector('[aria-label="Send text"]');
    expect(disabledSend).not.toBeNull();
    expect(
      disabledSend?.hasAttribute("disabled") ||
        disabledSend?.getAttribute("aria-disabled") === "true",
    ).toBe(true);
    channel.capture.mockRejectedValue(new Error("PREVIEW_ACCESS_DENIED"));
    await expect.element(page.getByTestId("simulator-frame")).not.toBeInTheDocument();
    await expect.element(page.getByText("PREVIEW_ACCESS_DENIED")).toBeVisible();
    expect(channel.input).not.toHaveBeenCalled();
    expect(channel.close).toHaveBeenCalled();
  } finally {
    await view.close();
  }
});

test("hosted SharedApp selects host native metadata without a web source and retains the web route", async () => {
  const channel = nativeChannel();
  fixture.client = client(channel);
  const view = await mount();
  try {
    await act(async () => view.root.render(<SharedAppRoute />));
    await expect.element(page.getByTestId("hosted-native-app")).toBeVisible();
    expect(fixture.client.openNative).toHaveBeenCalledWith("native", expect.any(AbortSignal));
    fixture.app = "web";
    await act(async () => view.root.render(<SharedAppRoute />));
    await expect.element(page.getByTestId("web-stream")).toHaveTextContent("web");
    expect(channel.close).toHaveBeenCalled();
  } finally {
    await view.close();
  }
});

test("localhost keeps its existing viewer gateway and opens no hosted channel", async () => {
  fixture.local = true;
  fixture.client = client();
  const view = await mount();
  try {
    await act(async () => view.root.render(<SharedAppRoute />));
    await expect.element(page.getByTestId("redirect")).toHaveTextContent("/viewer");
    expect(fixture.client.openNative).not.toHaveBeenCalled();
  } finally {
    await view.close();
  }
});

function downloads() {
  return { releaseId: "release", files: [], read: vi.fn(), close: vi.fn(async () => undefined) };
}

test.each(["selection", "back"] as const)(
  "native and build downloads coexist and dispose on %s",
  async (leaving) => {
    const channel = nativeChannel();
    const downloaded = downloads();
    const selectedClient = client(channel);
    const saved = selectedClient.connections();
    selectedClient.connections = () =>
      saved.map((entry) =>
        entry.connectionId === "native"
          ? Object.assign({}, entry, { buildDownloads: true as const })
          : entry,
      );
    selectedClient.openBuildDownloads = vi.fn(async () => downloaded);
    fixture.client = selectedClient;
    const view = await mount(1200, 800);
    try {
      await act(async () => view.root.render(<SharedAppRoute />));
      await expect.element(page.getByTestId("simulator-frame")).toBeVisible();
      await page.getByRole("button", { name: "Download build", exact: true }).click();
      await expect.element(page.getByText("No build files available.")).toBeVisible();
      expect(selectedClient.openNative).toHaveBeenCalledWith("native", expect.any(AbortSignal));
      expect(selectedClient.openBuildDownloads).toHaveBeenCalledExactlyOnceWith(
        "native",
        expect.any(AbortSignal),
      );
      const nativeSignal = vi.mocked(selectedClient.openNative).mock.calls[0]![1];
      const downloadSignal = vi.mocked(selectedClient.openBuildDownloads).mock.calls[0]![1]!;
      if (leaving === "selection") {
        fixture.app = "web";
        await act(async () => view.root.render(<SharedAppRoute />));
        await expect.element(page.getByTestId("web-stream")).toHaveTextContent("web");
      } else {
        await page.getByRole("button", { name: "Back to your apps", exact: true }).click();
        expect(fixture.replace).toHaveBeenCalledExactlyOnceWith("/viewer");
        // The router boundary records navigation; unmount models leaving this route.
        await act(async () => view.root.render(null));
      }
      expect(nativeSignal.aborted).toBe(true);
      expect(downloadSignal.aborted).toBe(true);
      expect(channel.close).toHaveBeenCalledOnce();
      expect(downloaded.close).toHaveBeenCalledOnce();
      await expect.element(page.getByTestId("hosted-native-app")).not.toBeInTheDocument();
    } finally {
      await view.close();
    }
  },
);

test("rendered metadata takes precedence over native while retaining build downloads and cleanup", async () => {
  const selectedClient = client();
  const saved = selectedClient.connections();
  selectedClient.connections = () =>
    saved.map((entry) =>
      entry.connectionId === "native"
        ? Object.assign({}, entry, {
            renderedPreview: true as const,
            buildDownloads: true as const,
          })
        : entry,
    );
  const rendered = {
    width: 1280,
    height: 800,
    frame: vi.fn(),
    input: vi.fn(),
    close: vi.fn(async () => undefined),
  };
  const downloaded = downloads();
  selectedClient.openRendered = vi.fn(async () => rendered);
  selectedClient.openBuildDownloads = vi.fn(async () => downloaded);
  fixture.client = selectedClient;
  const view = await mount(1200, 800);
  try {
    await act(async () => view.root.render(<SharedAppRoute />));
    await expect.element(page.getByTestId("shared-rendered-app")).toBeVisible();
    await expect.element(page.getByTestId("rendered-pixels")).toBeVisible();
    expect(selectedClient.openRendered).toHaveBeenCalledExactlyOnceWith(
      "native",
      expect.any(AbortSignal),
    );
    expect(selectedClient.openNative).not.toHaveBeenCalled();
    await expect.element(page.getByTestId("hosted-native-app")).not.toBeInTheDocument();
    await page.getByRole("button", { name: "Download build", exact: true }).click();
    await expect.element(page.getByText("No build files available.")).toBeVisible();
    expect(selectedClient.openBuildDownloads).toHaveBeenCalledExactlyOnceWith(
      "native",
      expect.any(AbortSignal),
    );
    const renderedSignal = vi.mocked(selectedClient.openRendered).mock.calls[0]![1]!;
    const downloadSignal = vi.mocked(selectedClient.openBuildDownloads).mock.calls[0]![1]!;
    await page.getByRole("button", { name: "Back to apps", exact: true }).click();
    expect(fixture.replace).toHaveBeenCalledExactlyOnceWith("/viewer");
    await act(async () => view.root.render(null));
    expect(renderedSignal.aborted).toBe(true);
    expect(downloadSignal.aborted).toBe(true);
    expect(rendered.close).toHaveBeenCalledOnce();
    expect(downloaded.close).toHaveBeenCalledOnce();
    expect(selectedClient.openNative).not.toHaveBeenCalled();
  } finally {
    await view.close();
  }
});
