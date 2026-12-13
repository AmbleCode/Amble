import React, { act, createElement, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import type { AgentEngineeringRuntimeResult } from "@getpaseo/protocol/agent-engineering-runtime";
import { darkTheme, lightTheme } from "@/styles/theme";
import { AgentEngineeringRuntime } from "./connected";
import type { EngineeringRuntimeClient } from "./model";

const fixture = vi.hoisted(() => ({
  theme: "light",
  width: 1280,
  active: true,
  connected: true,
  supported: true,
  allowed: true,
  uiCwd: "/project",
  agentCwd: "/project",
  agentWorkspaceId: "workspace",
  liveAgentCwd: null as string | null,
  liveAgentWorkspaceId: null as string | null,
  client: null as EngineeringRuntimeClient | null,
}));
vi.mock("react-native-unistyles", async () => {
  const themes = await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const current = () => (fixture.theme === "dark" ? themes.darkTheme : themes.lightTheme);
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
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: fixture.width < 768 ? "xs" : "lg" },
    }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
  };
});
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.width < 768,
}));
vi.mock("@/components/retained-panel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/retained-panel")>()),
  useRetainedPanelActive: () => fixture.active,
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeIsConnected: () => fixture.connected,
  getHostRuntimeStore: () => ({
    getSnapshot: () => ({
      connectionStatus: fixture.connected ? "online" : "offline",
      client: fixture.client,
    }),
  }),
}));
vi.mock("@/stores/session-store", () => {
  const state = (agentCwd = fixture.agentCwd, agentWorkspaceId = fixture.agentWorkspaceId) => ({
    sessions: {
      connection: {
        client: fixture.client,
        serverInfo: {
          serverId: "actual-computer",
          features: { agentEngineering: fixture.supported },
          permissions: fixture.allowed ? ["daemon.manage"] : [],
        },
        agents: new Map([["agent", { id: "agent", workspaceId: agentWorkspaceId, cwd: agentCwd }]]),
        agentDetails: new Map(),
      },
    },
  });
  return {
    useSessionStore: Object.assign(
      (select: (value: ReturnType<typeof state>) => unknown) => select(state()),
      {
        getState: () =>
          state(
            fixture.liveAgentCwd ?? fixture.agentCwd,
            fixture.liveAgentWorkspaceId ?? fixture.agentWorkspaceId,
          ),
      },
    ),
  };
});

const scope = {
  computerId: "actual-computer",
  projectId: "project",
  workspaceId: "workspace",
  agentId: "agent",
  runId: "request1",
};
const source = { revision: "actual-source", policyRevision: "actual-policy" },
  at = "2026-10-24T12:00:00Z";
function reply(action: string): AgentEngineeringRuntimeResult {
  if (action === "run.inspect")
    return {
      action,
      record: {
        version: 1,
        scope,
        currentSource: source,
        observedAt: at,
        run: {
          scope,
          source,
          requestId: "request1",
          request: "Fix the current project and preserve the selected task",
          producer: { agentId: "agent", provider: "codex", model: null, sessionId: "native" },
          contextPlanId: null,
          startedAt: at,
          endedAt: null,
          settlement: "running",
          goal: { id: "goal", status: "active", authority: "native" },
          blockers: [],
          freshness: "unknown",
        },
        checks: [],
        reviews: [],
        usage: null,
        coverage: { run: "unknown", checks: "missing", review: "missing", usage: "missing" },
        blockers: [],
      },
    };
  if (action === "progress.inspect")
    return {
      action,
      snapshot: {
        scope,
        source,
        historySize: 0,
        historyLimit: 64,
        coverage: "unknown",
        waiting: "permission",
        ended: false,
        advisories: [],
      },
    };
  if (action === "provider.inspect" || action === "provider.diagnose")
    return {
      action,
      report: {
        version: 1,
        scope,
        source,
        runtime: {
          provider: "codex",
          runtimeId: "codex",
          version: "0.159.2",
          sessionId: "native",
          configurationRevision: "actual-config",
        },
        observedAt: at,
        diagnostic: null,
        capabilities: (
          [
            "instructions",
            "instruction-consumption",
            "tools",
            "permissions",
            "review",
            "goals",
            "context-usage",
            "compaction",
          ] as const
        ).map((capability) => ({
          capability,
          configured: "unknown",
          delivered: "unknown",
          observed:
            action === "provider.diagnose" && capability === "tools" ? "supported" : "unknown",
          freshness: "unknown",
          evidence:
            action === "provider.diagnose" && capability === "tools"
              ? [
                  {
                    scope,
                    source,
                    runtime: {
                      provider: "codex",
                      runtimeId: "codex",
                      version: "0.159.2",
                      sessionId: "native",
                      configurationRevision: "actual-config",
                    },
                    capability: "tools",
                    stage: "observed",
                    status: "supported",
                    referenceId: "installed-read-receipt",
                    observedAt: at,
                    origin: "installed-diagnostic",
                    diagnostic: null,
                  },
                ]
              : [],
          diagnosticAvailable: capability === "tools",
          blocker: null,
        })),
      },
    };
  throw new Error("Unexpected action");
}
let root: Root | undefined, container: HTMLDivElement | undefined;
const view = () => (
  <AgentEngineeringRuntime
    serverId="connection"
    projectId="project"
    workspaceId="workspace"
    agentId="agent"
    cwd={fixture.uiCwd}
  />
);
beforeAll(async () => {
  // Match the shipped font and RN Web alias from public/index.html.
  const url = new URL("../../../../public/fonts/source-sans-3.woff2", import.meta.url).href;
  for (const family of ["Source Sans 3", "System"]) {
    const font = new FontFace(family, `url("${url}")`, { weight: "200 900", style: "normal" });
    document.fonts.add(await font.load());
  }
  await document.fonts.ready;
});
beforeEach(() => {
  fixture.active = true;
  fixture.connected = true;
  fixture.supported = true;
  fixture.allowed = true;
  fixture.uiCwd = "/project";
  fixture.agentCwd = "/project";
  fixture.agentWorkspaceId = "workspace";
  fixture.liveAgentCwd = null;
  fixture.liveAgentWorkspaceId = null;
  fixture.client = { agentEngineering: vi.fn(async ({ input }) => reply(input.action)) };
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
  vi.unstubAllGlobals();
});
function mount() {
  const theme = fixture.theme === "dark" ? darkTheme : lightTheme;
  container = document.createElement("div");
  Object.assign(container.style, {
    boxSizing: "border-box",
    width: "100%",
    maxWidth: "720px",
    padding: "16px",
    margin: "0 auto",
    background: theme.colors.surface1,
  });
  Object.assign(document.body.style, {
    margin: "0",
    background: theme.colors.surface0,
    fontFamily: theme.fontFamily.ui,
  });
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(view()));
}
it.each([
  { theme: "light", width: 1280 },
  { theme: "dark", width: 320 },
])(
  "uses real connected panels and explicit native diagnosis at $theme $width",
  async ({ theme, width }) => {
    fixture.theme = theme;
    fixture.width = width;
    await page.viewport(width, 900);
    mount();
    await expect.element(page.getByText("Goal active · native authority")).toBeVisible();
    await expect
      .element(page.getByText("Waiting for permission on actual-computer."))
      .toBeVisible();
    expect(fixture.client!.agentEngineering).toHaveBeenCalledTimes(3);
    await page.getByRole("button", { name: "Check installed Tools" }).click();
    expect(fixture.client!.agentEngineering).toHaveBeenCalledTimes(4);
    expect(vi.mocked(fixture.client!.agentEngineering).mock.calls[3]?.[0]).toMatchObject({
      projectId: "project",
      workspaceId: "workspace",
      agentId: "agent",
      cwd: "/project",
      input: {
        action: "provider.diagnose",
        capability: "tools",
        expected: {
          sessionId: "native",
          version: "0.159.2",
          configurationRevision: "actual-config",
        },
      },
    });
    await expect
      .element(page.getByText("Configured: unknown · Delivered: unknown · Observed: supported"))
      .toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.viewport(width, Math.max(1200, document.documentElement.scrollHeight));
    await page.screenshot({
      path: `../../../../../../../output/v020-ecc-20261024/runtime/connected-${theme}-${width}.png`,
    });
  },
);
it("uses the exact native Windows directory for connected reads and explicit diagnosis", async () => {
  fixture.uiCwd = "c:/project";
  fixture.agentCwd = "C:\\project";
  mount();
  await expect.element(page.getByText("Goal active · native authority")).toBeVisible();
  const request = vi.mocked(fixture.client!.agentEngineering);
  expect(request.mock.calls.map(([value]) => value)).toEqual(
    ["run.inspect", "provider.inspect", "progress.inspect"].map((action) => ({
      projectId: "project",
      workspaceId: "workspace",
      agentId: "agent",
      cwd: "C:\\project",
      input: { action },
    })),
  );
  await page.getByRole("button", { name: "Check installed Tools" }).click();
  expect(request).toHaveBeenCalledTimes(4);
  expect(request.mock.calls[3]?.[0]).toMatchObject({
    projectId: "project",
    workspaceId: "workspace",
    agentId: "agent",
    cwd: "C:\\project",
    input: {
      action: "provider.diagnose",
      capability: "tools",
      expected: {
        sessionId: "native",
        version: "0.159.2",
        configurationRevision: "actual-config",
      },
    },
  });
  await expect
    .element(page.getByText("Configured: unknown · Delivered: unknown · Observed: supported"))
    .toBeVisible();
});
it.each([
  {
    reason: "foreign directory",
    uiCwd: "C:/project",
    agentCwd: "C:\\other",
    workspaceId: "workspace",
  },
  {
    reason: "foreign workspace",
    uiCwd: "C:/project",
    agentCwd: "C:\\project",
    workspaceId: "other",
  },
  { reason: "empty directories", uiCwd: "", agentCwd: "", workspaceId: "workspace" },
  {
    reason: "different directory name case on Windows",
    uiCwd: "C:/project",
    agentCwd: "C:\\Project",
    workspaceId: "workspace",
  },
])("rejects $reason before runtime reads", async ({ uiCwd, agentCwd, workspaceId }) => {
  fixture.uiCwd = uiCwd;
  fixture.agentCwd = agentCwd;
  fixture.agentWorkspaceId = workspaceId;
  mount();
  await expect
    .element(page.getByText("Select a conversation in this workspace to inspect its run evidence."))
    .toBeVisible();
  expect(fixture.client!.agentEngineering).not.toHaveBeenCalled();
});
it.each(["native directory", "workspace"] as const)(
  "rejects late Windows replies and further reads after the captured %s changes",
  async (changed) => {
    fixture.uiCwd = "C:/project";
    fixture.agentCwd = "C:\\project";
    const pending: { action: string; release(result: AgentEngineeringRuntimeResult): void }[] = [];
    const request = vi.mocked(fixture.client!.agentEngineering);
    request.mockImplementation(
      ({ input }) =>
        new Promise((resolve) => {
          pending.push({ action: input.action, release: resolve });
        }),
    );
    mount();
    expect(request).toHaveBeenCalledTimes(3);
    // Retire the live identity before a store notification/render can replace the scope.
    if (changed === "native directory") fixture.liveAgentCwd = "C:/project";
    else fixture.liveAgentWorkspaceId = "other";
    await act(async () => {
      for (const value of pending) value.release(reply(value.action));
    });
    await expect.element(page.getByText("No run evidence is available.")).toBeVisible();
    expect(container!.textContent).not.toContain("Goal active");
    expect(container!.textContent).not.toContain("0.159.2");
    expect(container!.textContent).not.toContain("Waiting for permission on actual-computer.");
    await page.getByRole("button", { name: "Refresh run evidence" }).click();
    expect(request).toHaveBeenCalledTimes(3);
  },
);
it("denied, offline, old-host and hidden destinations issue no request or retained metadata", async () => {
  fixture.theme = "light";
  fixture.width = 390;
  await page.viewport(390, 900);
  fixture.supported = false;
  mount();
  await expect
    .element(
      page.getByText("Update this computer to inspect run evidence and provider capabilities."),
    )
    .toBeVisible();
  expect(fixture.client!.agentEngineering).not.toHaveBeenCalled();
  fixture.supported = true;
  fixture.allowed = false;
  act(() => root!.render(view()));
  await expect
    .element(page.getByText("Run evidence requires this computer’s management permission."))
    .toBeVisible();
  expect(fixture.client!.agentEngineering).not.toHaveBeenCalled();
  fixture.allowed = true;
  fixture.connected = false;
  act(() => root!.render(view()));
  await expect
    .element(page.getByText("Connect to this computer to inspect run evidence."))
    .toBeVisible();
  fixture.active = false;
  act(() => root!.render(view()));
  expect(container!.textContent).toBe("");
  expect(fixture.client!.agentEngineering).not.toHaveBeenCalled();
});
