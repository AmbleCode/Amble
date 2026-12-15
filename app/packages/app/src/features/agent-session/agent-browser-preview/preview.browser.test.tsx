import React, { act, createElement, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { useBrowserStore } from "@/desktop/browser/store";
import { useSessionStore, type Agent } from "@/stores/session-store";
import { darkTheme, lightTheme } from "@/styles/theme";
import { AgentBrowserPreview } from "./index";

const fixture = vi.hoisted(() => ({
  theme: "light",
  width: 1280,
  connection: "online" as "online" | "offline",
  requests: [] as unknown[],
  answer: null as unknown,
  openTab: vi.fn(),
  cancel: vi.fn(),
}));
vi.mock("react-i18next", async () => {
  const { agentBrowserPreviewResources } = await import("@/i18n/resources/agent-browser-preview");
  const strings: Record<string, string> = agentBrowserPreviewResources.en;
  return {
    useTranslation: () => ({
      t: (key: string) => strings[key.replace("agentBrowserPreview.", "")] ?? key,
    }),
  };
});
vi.mock("@/runtime/host-runtime", () => {
  const client = {
    botLiveBrowser: async (request: { action: string }) => {
      fixture.requests.push(request);
      if (request.action === "agent_take")
        return {
          ...(fixture.answer as object),
          agentControl: { holder: "human", resumeSnapshotRequired: true },
        };
      if (request.action === "agent_hand_back")
        return {
          ...(fixture.answer as object),
          agentControl: { holder: "agent", resumeSnapshotRequired: true },
        };
      return fixture.answer;
    },
    cancelAgent: fixture.cancel,
  };
  return {
    useHostRuntimeConnectionStatus: () => fixture.connection,
    getHostRuntimeStore: () => ({ getClient: () => client }),
  };
});
// The native icon package draws nothing in the browser runner.
vi.mock("lucide-react-native", async () => {
  const original = await vi.importActual("lucide-react-native");
  const { X } = await import("lucide-react");
  return { ...original, X };
});
vi.mock("@/panels/pane-context", () => ({
  usePaneContext: () => ({ openTab: fixture.openTab }),
}));
vi.mock("@/constants/layout", async () => ({
  ...(await vi.importActual("@/constants/layout")),
  useIsCompactFormFactor: () => fixture.width < 720,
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

/** A drawn page, so the screenshots show a picture and not a blank box. */
function pagePixels(): string {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 400;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 640, 400);
  ctx.fillStyle = "#1f2937";
  ctx.fillRect(0, 0, 640, 48);
  ctx.font = "28px sans-serif";
  ctx.fillText("Example page the agent is reading", 40, 110);
  ctx.fillStyle = "#d1d5db";
  for (let line = 0; line < 6; line += 1) ctx.fillRect(40, 140 + line * 36, 520 - line * 30, 14);
  return canvas.toDataURL("image/jpeg").split(",")[1];
}

const driving = (patch: Record<string, unknown> = {}) => ({
  state: {},
  heldByYou: false,
  interactive: false,
  paused: null,
  frame: {
    frameId: 1,
    dataBase64: pagePixels(),
    mimeType: "image/jpeg",
    width: 640,
    height: 400,
  },
  preview: { browserId: "tab-1", workspaceId: "workspace" },
  ...patch,
});
const idle = () => driving({ preview: null, frame: null });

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
    features: { agentBrowserPreview: true, ...features },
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
    root.render(<AgentBrowserPreview serverId="host" agentId="agent-a" />);
  });
}
const card = () => page.getByTestId("agent-browser-preview");

beforeEach(async () => {
  fixture.theme = "light";
  fixture.width = 1280;
  fixture.connection = "online";
  fixture.requests = [];
  fixture.answer = driving();
  fixture.openTab.mockReset();
  fixture.cancel.mockReset();
  useBrowserStore.setState({ browsersById: {} });
  await page.viewport(1280, 900);
});
afterEach(async () => {
  for (const { root, container } of mounts.splice(0)) {
    await act(async () => root.unmount());
    container.remove();
  }
  useSessionStore.getState().clearSession("host");
});

test("shows the driven tab while the agent is running", async () => {
  seed();
  await mount();
  await expect.element(card()).toBeVisible();
  await expect.element(page.getByText("Using the browser")).toBeVisible();
  expect(fixture.requests[0]).toEqual({ action: "preview", botId: "agent-a" });
});

test("shows nothing while the browser is idle", async () => {
  fixture.answer = idle();
  seed();
  await mount();
  await vi.waitFor(() => expect(fixture.requests.length).toBeGreaterThan(0));
  await expect.element(card()).not.toBeInTheDocument();
});

test.each([
  [
    "the turn has ended",
    { status: "idle" as const, turn: { phase: "idle" as const, cancellationRequestId: null } },
    {},
  ],
  ["the computer does not offer the preview", {}, { agentBrowserPreview: false }],
])("asks for nothing when %s", async (_name, patch, features) => {
  seed(patch, features);
  await mount();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(fixture.requests).toEqual([]);
  await expect.element(card()).not.toBeInTheDocument();
});

test("hides as soon as the turn ends", async () => {
  seed();
  await mount();
  await expect.element(card()).toBeVisible();
  await act(async () => {
    useSessionStore
      .getState()
      .setAgents(
        "host",
        new Map([
          [
            "agent-a",
            agent({ status: "idle", turn: { phase: "idle", cancellationRequestId: null } }),
          ],
        ]),
      );
  });
  await expect.element(card()).not.toBeInTheDocument();
});

test("opens the tab where this device has it", async () => {
  useBrowserStore.setState({
    browsersById: { "tab-1": { browserId: "tab-1" } as never },
  });
  seed();
  await mount();
  await userEvent.click(page.getByRole("button", { name: "Open tab" }));
  expect(fixture.openTab).toHaveBeenCalledWith({ kind: "browser", browserId: "tab-1" });
});

test("offers no tab on a device that does not have it, and enlarges instead", async () => {
  seed();
  await mount();
  await expect.element(card()).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Open tab" })).not.toBeInTheDocument();
  await userEvent.click(page.getByRole("button", { name: "Enlarge preview" }));
  await expect.element(page.getByRole("button", { name: "Shrink preview" })).toBeVisible();
});

test("stays hidden for the rest of the run once a person hides it", async () => {
  seed();
  await mount();
  await userEvent.click(page.getByRole("button", { name: "Hide browser preview" }));
  await expect.element(card()).not.toBeInTheDocument();
  const asked = fixture.requests.length;
  await vi.waitFor(() => expect(fixture.requests.length).toBeGreaterThan(asked), {
    timeout: 5_000,
  });
  await expect.element(card()).not.toBeInTheDocument();
  const run = (patch: Partial<Agent>) =>
    act(async () => {
      useSessionStore.getState().setAgents("host", new Map([["agent-a", agent(patch)]]));
    });
  await run({ status: "idle", turn: { phase: "idle", cancellationRequestId: null } });
  await run({});
  await expect.element(card()).toBeVisible();
});

test("says why there are no pixels while a secret field is focused", async () => {
  fixture.answer = driving({ frame: null, paused: "secret" });
  seed();
  await mount();
  await expect.element(page.getByText("Hidden while a password field is focused")).toBeVisible();
});

test.each([
  ["desktop-light", 1280, "light"],
  ["desktop-dark", 1280, "dark"],
  ["compact-light", 390, "light"],
  ["compact-dark", 390, "dark"],
])("renders %s", async (name, width, theme) => {
  fixture.width = width;
  fixture.theme = theme;
  await page.viewport(width, 844);
  if (width > 720)
    useBrowserStore.setState({ browsersById: { "tab-1": { browserId: "tab-1" } as never } });
  fixture.answer = driving({ agentControl: { holder: "agent", resumeSnapshotRequired: false } });
  seed();
  await mount();
  await expect.element(card()).toBeVisible();
  const surface = page.getByTestId("preview-surface");
  await surface.screenshot({ path: `.vitest-screenshots/${name}.png` });
  await userEvent.click(page.getByRole("button", { name: "Take control" }));
  await expect.element(page.getByRole("button", { name: "Hand back" })).toBeVisible();
  await surface.screenshot({ path: `.vitest-screenshots/${name}-you-control.png` });
  if (width < 720) {
    await userEvent.click(page.getByRole("button", { name: "Enlarge preview" }));
    await surface.screenshot({ path: `.vitest-screenshots/${name}-enlarged.png` });
  }
  const box = (await card().element()).getBoundingClientRect();
  expect(box.right).toBeLessThanOrEqual(width);
});

test("Take control and Hand back go to the host, and Stop cancels the agent", async () => {
  fixture.answer = driving({ agentControl: { holder: "agent", resumeSnapshotRequired: false } });
  seed();
  await mount();
  await userEvent.click(page.getByRole("button", { name: "Take control" }));
  expect(fixture.requests).toContainEqual({ action: "agent_take", botId: "agent-a" });
  await expect.element(page.getByText("You have control")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Hand back" }));
  expect(fixture.requests).toContainEqual({ action: "agent_hand_back", botId: "agent-a" });
  await expect.element(page.getByRole("button", { name: "Take control" })).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Stop" }));
  expect(fixture.cancel).toHaveBeenCalledWith("agent-a");
});

test("offers no control buttons when the host does not report who controls the tab", async () => {
  seed();
  await mount();
  await expect.element(card()).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Take control" })).not.toBeInTheDocument();
});
