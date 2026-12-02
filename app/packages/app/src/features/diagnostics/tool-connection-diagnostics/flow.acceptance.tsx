import type { Theme } from "@/styles/theme";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, inject, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { darkTheme as darkPalette, lightTheme as lightPalette } from "@/styles/theme";
import { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useWindowDimensions } from "react-native";
const fixture = vi.hoisted(() => ({
  mode: "light",
  visible: true,
  connected: true,
  canManage: true,
  supported: true,
  client: null as unknown,
  agents: new Map<string, { id: string; title: string }>(),
}));
// The base unit aliases deliberately render no native sheet or SVG. Restore the
// installed web presenter and matching icons for this interaction/appearance route.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("lucide-react-native", async () => import("lucide-react"));
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("@/runtime/host-runtime", () => ({ useHostRuntimeClient: () => fixture.client }));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => fixture.supported }));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({ sessions: { host: { agents: fixture.agents } } }),
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/constants/layout", () => ({ useIsCompactFormFactor: () => window.innerWidth < 600 }));
vi.mock("@/constants/platform", async (original) => ({
  ...(await original<object>()),
  isNative: false,
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: Record<string, unknown> | ((theme: Theme) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
  };
});
import { ToolDiagnosticsToolsSection } from "./tools-section";
declare module "vitest" {
  export interface ProvidedContext {
    toolDiagnosticsFixture: { url: string; control: string };
  }
}
let container: HTMLDivElement;
let root: Root;
let client: DaemonClient;
let servers: Awaited<ReturnType<DaemonClient["listMcpRegistry"]>>["servers"];
const control = () => inject("toolDiagnosticsFixture").control;
async function mode(value: string) {
  return fetch(control(), { method: "POST", body: value }).then((response) => response.json());
}
function DiagnosticsHarness() {
  const { height } = useWindowDimensions();
  const rootStyle = React.useMemo(() => ({ minHeight: height }), [height]);
  return (
    <GestureHandlerRootView style={rootStyle}>
      <BottomSheetModalProvider>
        <PanelVisibilityProvider visible={fixture.visible}>
          <ToolDiagnosticsToolsSection
            serverId="host"
            computerName="Fixture computer"
            servers={servers}
            canManage={fixture.canManage}
            isConnected={fixture.connected}
          />
        </PanelVisibilityProvider>
      </BottomSheetModalProvider>
    </GestureHandlerRootView>
  );
}
function render() {
  document.body.style.backgroundColor =
    fixture.mode === "dark" ? darkPalette.colors.background : lightPalette.colors.background;
  root.render(<DiagnosticsHarness />);
}
beforeEach(async () => {
  await page.viewport(1280, 900);
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  fixture.visible = true;
  fixture.connected = true;
  fixture.canManage = true;
  fixture.supported = true;
  fixture.agents = new Map();
  await mode("ok");
  client = new DaemonClient({
    url: inject("toolDiagnosticsFixture").url,
    clientId: "browser-tool-diagnostics-fixture",
  });
  await Promise.race([
    client.connect(),
    new Promise<never>((_resolve, reject) =>
      setTimeout(() => reject(new Error("fixture connect deadline")), 6000),
    ),
  ]);
  fixture.client = client;
  servers = (await client.listMcpRegistry()).servers;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => render());
});
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  container?.remove();
  // A correlated read is a transport barrier after UI subscription release/cancel.
  // Do not close the SDK with the fixture's release reply still outstanding.
  await client?.listMcpRegistry();
  // Release/cancel may be dispatched by a subscription's async disposer.
  // Yield once, then use another correlated round trip before closing its transport.
  await new Promise((resolve) => setTimeout(resolve, 0));
  await client?.listMcpRegistry();
  await client?.close();
  vi.restoreAllMocks();
});
async function review(name = "validation") {
  const toggle = page.getByTestId("tool-diagnostics-drawer-toggle");
  if (toggle.element().getAttribute("aria-expanded") !== "true") await toggle.click();
  await page.getByRole("button", { name: /^Server \(/ }).click();
  await page.getByRole("button", { name, exact: true }).click();
  await page.getByRole("button", { name: /^(Review connection test|Review again)$/ }).click();
  await expect
    .element(
      page.getByText(`Review · ${name} · ${name === "local" ? "stdio" : "http"}`, { exact: true }),
    )
    .toBeVisible();
}
test("real UI → daemon → SDK HTTP success/401/off/recovery; schemas only on explicit request", async () => {
  await review();
  await page.getByRole("button", { name: "Test connection", exact: true }).click();
  await expect.element(page.getByText("Last SDK probe: reachable", { exact: true })).toBeVisible();
  expect(container.textContent).not.toContain('"properties"');
  await page.getByRole("button", { name: /^Tool schema \(/ }).click();
  await page.getByRole("button", { name: "validation_0_0", exact: true }).click();
  await expect.element(page.getByText('"count"', { exact: false })).toBeVisible();
  for (const [value, label] of [
    ["auth", "Last SDK probe: authentication-failed · TOOL_DIAGNOSTICS_AUTHENTICATION"],
    ["transport", "Last SDK probe: transport-failed · TOOL_DIAGNOSTICS_TRANSPORT"],
    ["ok", "Last SDK probe: reachable"],
  ]) {
    await mode(value!);
    await page.getByRole("button", { name: "Test connection", exact: true }).click();
    await expect.element(page.getByText(label!, { exact: true })).toBeVisible();
    expect(container.textContent).not.toContain('"count"');
  }
  const observed = await mode("ok");
  expect(observed.methods).not.toContain("tools/call");
  expect(container.textContent).not.toContain("fixture-private");
});
test("credential-only config change invalidates report; disconnected, hidden and old host fence views", async () => {
  await review();
  await page.getByRole("button", { name: "Test connection", exact: true }).click();
  await expect.element(page.getByText("Last SDK probe: reachable", { exact: true })).toBeVisible();
  const current = await client.listMcpRegistry();
  const url = current.servers.find((server) => server.name === "validation")!.url!;
  await client.setMcpRegistry({
    servers: {
      validation: { type: "http", url, headers: { Authorization: "different-fixture-only" } },
    },
  });
  await expect
    .element(page.getByText("Last SDK probe: reachable", { exact: true }))
    .not.toBeInTheDocument();
  await act(async () => {
    fixture.connected = false;
    render();
  });
  await expect
    .element(page.getByText("Disconnected from this computer.", { exact: false }))
    .toBeVisible();
  await act(async () => {
    fixture.visible = false;
    render();
  });
  expect(container.textContent).toBe("");
  await act(async () => {
    fixture.visible = true;
    fixture.connected = true;
    fixture.supported = false;
    render();
  });
  await page.getByTestId("tool-diagnostics-drawer-toggle").click();
  await expect
    .element(
      page.getByText("Update this computer to test saved tool connections.", { exact: false }),
    )
    .toBeVisible();
});

test("closed by default; no saved server exposes no conversation list or test controls", async () => {
  fixture.agents = new Map(
    Array.from({ length: 60 }, (_, i) => [
      `chat-${i}`,
      { id: `chat-${i}`, title: `Conversation ${i}` },
    ]),
  );
  servers = [];
  const reviewSpy = vi.spyOn(client, "reviewToolConnection");
  await act(async () => render());
  await expect
    .element(page.getByTestId("tool-diagnostics-drawer-toggle"))
    .toHaveAttribute("aria-expanded", "false");
  await expect
    .element(page.getByText("Save a server above to test it", { exact: true }))
    .toBeVisible();
  await page.screenshot({
    path: "../../../../../../../output/tool-diagnostics-drawer-20261017/drawer-collapsed-1280.png",
    fullPage: true,
  });
  await page.getByTestId("tool-diagnostics-drawer-toggle").click();
  await expect.element(page.getByText("No saved servers yet", { exact: true })).toBeVisible();
  expect(container.textContent).not.toContain("Conversation 59");
  expect(container.querySelectorAll('[role="button"]')).toHaveLength(2);
  expect(reviewSpy).not.toHaveBeenCalled();
  await page.screenshot({
    path: "../../../../../../../output/tool-diagnostics-drawer-20261017/drawer-empty-1280.png",
    fullPage: true,
  });
  fixture.canManage = false;
  await act(async () => render());
  expect(container.textContent).toBe("");
});

test.each(["light", "dark"])(
  "%s searchable conversation picker retains long selections and clears comparison",
  async (theme) => {
    fixture.mode = theme;
    fixture.agents = new Map(
      Array.from({ length: 60 }, (_, i) => [
        `chat-${i}`,
        {
          id: `chat-${i}`,
          title: `Conversation ${i}: investigate saved tool settings and preserve the complete long title for review`,
        },
      ]),
    );
    const title = fixture.agents.get("chat-59")!.title;
    await page.viewport(1280, 900);
    const reviewOriginal = client.reviewToolConnection.bind(client);
    const reviewSpy = vi
      .spyOn(client, "reviewToolConnection")
      .mockImplementation(async (name, agentId, signal) => ({
        ...(await reviewOriginal(name, undefined, signal)),
        ...(agentId
          ? {
              launch: {
                agentId,
                provider: "claude",
                status: "unavailable" as const,
                authentication: "not-established-by-sdk-probe" as const,
                discovery: "native-discovery-not-reported" as const,
              },
            }
          : {}),
      }));
    const probeSpy = vi.spyOn(client, "testToolConnection");
    await act(async () => render());
    await page.getByTestId("tool-diagnostics-drawer-toggle").click();
    await page.getByRole("button", { name: /^Server \(/ }).click();
    await page.getByRole("button", { name: "validation", exact: true }).click();
    await page.getByRole("button", { name: /^Compare with conversation \(/ }).click();
    await page.getByPlaceholder("Search conversations").fill("does-not-exist");
    await expect
      .element(page.getByText("No matching conversations", { exact: true }))
      .toBeVisible();
    await page.getByPlaceholder("Search conversations").fill("Conversation 59");
    await page.screenshot({
      path: `../../../../../../../output/tool-diagnostics-drawer-20261017/picker-${theme}-1280.png`,
    });
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(reviewSpy).not.toHaveBeenCalled();
    expect(probeSpy).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Review connection test", exact: true }).click();
    await expect.element(page.getByText("Not running", { exact: true })).toBeVisible();
    expect(reviewSpy).toHaveBeenCalledWith("validation", "chat-59", expect.any(AbortSignal));
    await page.viewport(390, 844);
    await page.screenshot({
      path: `../../../../../../../output/tool-diagnostics-drawer-20261017/comparison-${theme}-390.png`,
      fullPage: true,
    });
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    await page.getByTestId("tool-diagnostics-drawer-toggle").click();
    await page.getByTestId("tool-diagnostics-drawer-toggle").click();
    await expect
      .element(
        page.getByRole("button", { name: `Compare with conversation (${title})`, exact: true }),
      )
      .toBeVisible();
    expect(container.textContent).not.toContain("Not running");
    // Compact web uses the shared anchored picker; native retains the sheet owner.
    await page.getByRole("button", { name: /^Compare with conversation \(/ }).click();
    await page.getByPlaceholder("Search conversations").fill("Conversation 59");
    await expect.element(page.getByRole("button", { name: title, exact: true })).toBeVisible();
    await page.screenshot({
      path: `../../../../../../../output/tool-diagnostics-drawer-20261017/picker-${theme}-390.png`,
      fullPage: true,
    });
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    await page.getByPlaceholder("Search conversations").fill("");
    await page.getByRole("button", { name: "None", exact: true }).click();
    await expect
      .element(page.getByRole("button", { name: "Compare with conversation (None)", exact: true }))
      .toBeVisible();
    expect(probeSpy).not.toHaveBeenCalled();
    await page.getByTestId("tool-diagnostics-drawer-toggle").click();
    fixture.agents = new Map();
    servers = servers.filter((entry) => entry.name !== "validation");
    await act(async () => render());
    await page.getByTestId("tool-diagnostics-drawer-toggle").click();
    await expect
      .element(page.getByRole("button", { name: "Server (Choose a saved server)", exact: true }))
      .toBeVisible();
  },
);

test("closing the drawer cancels review and fences its late response while retaining selection", async () => {
  await review();
  let finish!: (value: Awaited<ReturnType<DaemonClient["reviewToolConnection"]>>) => void;
  let pendingSignal: AbortSignal | undefined;
  vi.spyOn(client, "reviewToolConnection").mockImplementation((_name, _agentId, signal) => {
    pendingSignal = signal;
    return new Promise((resolve) => {
      finish = resolve;
    });
  });
  await page.getByRole("button", { name: "Review again", exact: true }).click();
  await page.getByTestId("tool-diagnostics-drawer-toggle").click();
  expect(pendingSignal?.aborted).toBe(true);
  finish({
    serverName: "validation",
    revision: "late-result",
    transport: "http",
    provenance: "saved-host-registry",
  });
  await page.getByTestId("tool-diagnostics-drawer-toggle").click();
  await expect
    .element(page.getByRole("button", { name: "Server (validation)", exact: true }))
    .toBeVisible();
  expect(container.textContent).not.toContain("late-result");
  await expect
    .element(page.getByRole("button", { name: "Review connection test", exact: true }))
    .toBeVisible();
});
test.each(["light", "dark"])(
  "%s compact and desktop show truthful partial/unsupported and readable review",
  async (theme) => {
    fixture.mode = theme;
    await page.viewport(390, 844);
    await act(async () => render());
    await review();
    await mode("pages");
    await page.getByRole("button", { name: "Test connection", exact: true }).click();
    await expect
      .element(page.getByText("Partial discovery; more tools may exist.", { exact: false }))
      .toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    await page.screenshot({
      path: `../../../../../../../output/tool-diagnostics-drawer-20261017/tools-${theme}-390.png`,
      fullPage: true,
    });
    await page.viewport(1280, 900);
    await review("local");
    await expect
      .element(page.getByRole("button", { name: "Test connection", exact: true }))
      .toBeDisabled();
    await expect
      .element(
        page.getByText("TOOL_DIAGNOSTICS_UNSUPPORTED: only JSON Streamable HTTP is qualified.", {
          exact: false,
        }),
      )
      .toBeVisible();
    await page.screenshot({
      path: `../../../../../../../output/tool-diagnostics-drawer-20261017/tools-${theme}-1280.png`,
      fullPage: true,
    });
  },
);
