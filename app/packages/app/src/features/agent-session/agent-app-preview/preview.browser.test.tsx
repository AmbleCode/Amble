import React, { act, createElement, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { useBrowserStore } from "@/desktop/browser/store";
import { useSessionStore, type Agent } from "@/stores/session-store";
import { darkTheme, lightTheme } from "@/styles/theme";
import { previewDeviceName } from "./device-name";
import { AgentSurfacePreviews } from "./index";

const fixture = vi.hoisted(() => ({
  theme: "light",
  width: 1280,
  requests: [] as unknown[],
  browser: null as unknown,
  app: null as Record<string, unknown> | null,
  openTab: vi.fn(),
}));
vi.mock("react-i18next", async () => {
  const { agentAppPreviewResources } = await import("@/i18n/resources/agent-app-preview");
  const { agentBrowserPreviewResources } = await import("@/i18n/resources/agent-browser-preview");
  const all: Record<string, Record<string, string>> = {
    agentAppPreview: agentAppPreviewResources.en,
    agentBrowserPreview: agentBrowserPreviewResources.en,
  };
  return {
    useTranslation: () => ({
      t: (key: string, values?: { device?: string }) => {
        const [group, name] = key.split(".");
        return (all[group!]?.[name!] ?? key).replace("{{device}}", values?.device ?? "");
      },
    }),
  };
});
vi.mock("@/runtime/host-runtime", () => {
  const client = {
    botLiveBrowser: async () => fixture.browser,
    getAgentPreviewActivity: async (...args: unknown[]) => {
      fixture.requests.push(args);
      return fixture.app;
    },
  };
  return {
    useHostRuntimeConnectionStatus: () => "online",
    getHostRuntimeStore: () => ({ getClient: () => client }),
  };
});
vi.mock("@/panels/pane-context", () => ({
  usePaneContext: () => ({
    openTab: fixture.openTab,
    workspace: { serverId: "host", workspaceId: "workspace" },
  }),
}));
vi.mock("@/stores/session-store-hooks", () => ({
  useWorkspace: () => ({ projectId: "project" }),
}));
// The sheet streams a real device; the card only has to open it.
vi.mock("@/features/app-development/app-preview", () => ({
  NativePreviewSheet: () => <div data-testid="native-preview-sheet" />,
}));
vi.mock("@/constants/layout", async () => ({
  ...(await vi.importActual("@/constants/layout")),
  useIsCompactFormFactor: () => fixture.width < 720,
}));
// The test setup draws icons as empty spans; these two draw their Lucide paths for the pictures.
const glyph = vi.hoisted(() => (paths: string[]) => () => (
  <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#8b8f97" strokeWidth={2}>
    {paths.map((d) => (
      <path key={d} d={d} />
    ))}
  </svg>
));
vi.mock("lucide-react-native/icons/x", () => ({ default: glyph(["M18 6 6 18", "m6 6 12 12"]) }));
vi.mock("lucide-react-native/icons/monitor-play", () => ({
  default: glyph(["M2 5h20v12H2z", "M10 8l5 3-5 3z", "M12 17v4", "M8 21h8"]),
}));
// Replace native registration only; render shipped controls with shipped palettes and tokens.
vi.mock("react-native-unistyles", async () => {
  const { lightTheme: light, darkTheme: dark } = await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const current = () => (fixture.theme === "dark" ? dark : light);
  return {
    StyleSheet: {
      ...NativeStyleSheet,
      create: (
        styles:
          | Record<string, unknown>
          | ((theme: ReturnType<typeof current>) => Record<string, unknown>),
      ) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (typeof styles === "function" ? styles(current()) : styles)[key],
          },
        ),
    },
    withUnistyles: (
      Component: ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: fixture.width < 720 ? "xs" : "md" },
    }),
  };
});

/** A drawn screen of the given shape, so the pictures show a device and not a blank box. */
function screen(width: number, height: number, accent: string): string {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#f3f4f6";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, width, height * 0.18);
  ctx.fillStyle = "#9ca3af";
  for (let line = 0; line < 4; line += 1)
    ctx.fillRect(width * 0.1, height * (0.3 + line * 0.15), width * 0.8, height * 0.06);
  return canvas.toDataURL("image/png").split(",")[1]!;
}

const answer = (
  platform: string | null,
  label: string | null,
  size: [number, number] | null,
  patch: Record<string, unknown> = {},
) => ({
  requestId: "r",
  agentId: "agent-a",
  preview: { kind: "native", id: "agent-1", platform, device: label },
  frameId: size ? `${size[0]}x${size[1]}` : null,
  frame: size
    ? {
        dataBase64: screen(size[0], size[1], "#2563eb"),
        mimeType: "image/png",
        width: size[0],
        height: size[1],
      }
    : null,
  paused: null,
  ...patch,
});
const apple = (device: string, os: string) => `Shop / Shop / ${device} / ${os}`;

const DEVICES = [
  ["iphone", "ios", apple("iPhone 17 Pro", "iOS 26.0"), [390, 844]],
  ["duo", "ios", apple("iPhone Duo", "iOS 26.0"), [844, 780]],
  ["ipad", "ios", apple('iPad Pro 13"', "iOS 26.0"), [1032, 1376]],
  ["carplay", "ios", apple("CarPlay on iPhone 17 Pro", "iOS 26.0"), [800, 480]],
  ["watch", "watchos", apple("Apple Watch Series 11", "watchOS 26.0"), [416, 496]],
  ["android", "android", "Android · app · debug", [412, 915]],
  ["wear", "wearos", "Wear OS · wear · debug · Large round", [454, 454]],
] as const;

const agent = (patch: Partial<Agent> = {}): Agent =>
  ({
    serverId: "host",
    id: "agent-a",
    provider: "codex",
    status: "running",
    turn: { phase: "open", turnId: "run", startedAt: null, cancellationRequestId: null },
    createdAt: new Date(0),
    updatedAt: new Date(0),
    lastActivityAt: new Date(0),
    pendingPermissions: [],
    labels: {},
    cwd: "/project",
    workspaceId: "workspace",
    ...patch,
  }) as Agent;

function seed(patch: Partial<Agent> = {}, features: Record<string, boolean> = {}) {
  const store = useSessionStore.getState();
  store.initializeSession("host", null);
  store.updateSessionServerInfo("host", {
    serverId: "host",
    hostname: "This computer",
    version: "test",
    permissions: ["daemon.manage"],
    features: { agentBrowserPreview: true, agentPreviewActivity: true, ...features },
  });
  store.setAgents("host", new Map([["agent-a", agent(patch)]]));
}

const mounts: { root: Root; container: HTMLDivElement }[] = [];
async function mount() {
  const container = document.createElement("div");
  container.dataset.testid = "preview-surface";
  Object.assign(container.style, {
    width: `${fixture.width}px`,
    background: (fixture.theme === "dark" ? darkTheme : lightTheme).colors.surface0,
    paddingBlock: "12px",
  });
  document.body.append(container);
  const root = createRoot(container);
  mounts.push({ root, container });
  await act(async () => {
    root.render(<AgentSurfacePreviews serverId="host" agentId="agent-a" />);
  });
}
async function unmount() {
  for (const { root, container } of mounts.splice(0)) {
    await act(async () => root.unmount());
    container.remove();
  }
}
const card = () => page.getByTestId("agent-app-preview");

beforeEach(async () => {
  fixture.theme = "light";
  fixture.width = 1280;
  fixture.requests = [];
  fixture.browser = { state: {}, frame: null, paused: null, preview: null };
  fixture.app = answer("ios", DEVICES[0][2], [390, 844]);
  fixture.openTab.mockReset();
  useBrowserStore.setState({ browsersById: {} });
  await page.viewport(1280, 900);
});
afterEach(async () => {
  await unmount();
  useSessionStore.getState().clearSession("host");
});

test("names each kind of device", () => {
  expect(DEVICES.map(([, platform, label]) => previewDeviceName(platform, label))).toEqual([
    "iPhone 17 Pro",
    "iPhone Duo",
    'iPad Pro 13"',
    "CarPlay on iPhone 17 Pro",
    "Apple Watch Series 11",
    "Android",
    "Wear OS · Large round",
  ]);
  expect(previewDeviceName("android", "Android emulator · Pixel_9")).toBe("Pixel_9");
});

test("names the device and opens its preview", async () => {
  seed();
  await mount();
  await expect.element(page.getByText("Using iPhone 17 Pro")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Open", exact: true }));
  expect(fixture.openTab).toHaveBeenCalledWith({ kind: "native_preview", previewId: "agent-1" });
});

test("opens the sheet for a preview opened without its own id", async () => {
  fixture.app = answer("ios", DEVICES[0][2], null, {
    preview: { kind: "native", id: "default", platform: "ios", device: DEVICES[0][2] },
  });
  seed();
  await mount();
  await expect.element(page.getByText("No screenshot yet")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Open", exact: true }));
  await expect.element(page.getByTestId("native-preview-sheet")).toBeInTheDocument();
});

test("hides until the run ends", async () => {
  seed();
  await mount();
  await expect.element(card()).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Hide preview card" }));
  await expect.element(card()).not.toBeInTheDocument();
});

test("asks for nothing once the turn has ended, or from a computer without it", async () => {
  seed({ status: "idle", turn: { phase: "idle", cancellationRequestId: null } });
  await mount();
  await expect.element(card()).not.toBeInTheDocument();
  await unmount();
  seed({}, { agentPreviewActivity: false });
  await mount();
  await expect.element(card()).not.toBeInTheDocument();
  expect(fixture.requests).toEqual([]);
});

test("shows one card, not two, for a web preview tab", async () => {
  fixture.browser = {
    state: {},
    paused: null,
    frame: null,
    preview: { browserId: "tab-1", workspaceId: "workspace" },
  };
  fixture.app = answer("web", "dev", [640, 400], {
    preview: { kind: "web", id: "tab-1", platform: "web", device: "dev" },
  });
  seed();
  await mount();
  await expect.element(page.getByText("Using dev")).toBeVisible();
  await expect.element(page.getByTestId("agent-browser-preview")).not.toBeInTheDocument();
});

test.each([
  ["desktop", 1280, "light"],
  ["desktop", 1280, "dark"],
  ["phone", 390, "light"],
  ["phone", 390, "dark"],
])("pictures at %s width, %s %s", async (name, width, theme) => {
  fixture.width = Number(width);
  fixture.theme = String(theme);
  await page.viewport(Number(width), 1600);
  const shots: [string, ReturnType<typeof answer>][] = [
    ...DEVICES.map(
      ([id, platform, label, size]) =>
        [id, answer(platform, label, [size[0], size[1]])] as [string, ReturnType<typeof answer>],
    ),
    [
      "web",
      answer("web", "dev", [640, 400], {
        preview: { kind: "web", id: "tab-1", platform: "web", device: "dev" },
      }),
    ],
    ["no-picture", answer(null, null, null)],
  ];
  seed();
  const stack = document.createElement("div");
  stack.dataset.testid = "stack";
  stack.style.width = `${width}px`;
  document.body.append(stack);
  for (const [, value] of shots) {
    fixture.app = value;
    await mount();
    const mounted = mounts.at(-1)!.container;
    await vi.waitFor(() => expect(mounted.textContent).toContain("Using"));
    await vi.waitFor(() =>
      expect([...mounted.querySelectorAll("img")].every((image) => image.complete)).toBe(true),
    );
    stack.append(mounted);
  }
  await page.screenshot({
    element: page.getByTestId("stack"),
    path: `__screenshots__/card-${name}-${theme}.png`,
  });
  await unmount();
  stack.remove();
});
