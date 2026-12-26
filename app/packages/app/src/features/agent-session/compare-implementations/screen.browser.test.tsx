import React from "react";
import { cleanup } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import type { Comparison, ComparisonPorts } from "./model";
import { ComparisonScreen } from "./screen";

const fixture = vi.hoisted(() => ({
  enabled: false,
  permissions: ["workspace.read", "workspace.write", "workspace.manage"],
  focused: true,
  compact: false,
  records: [] as unknown[],
  profiles: [] as { id: string; name: string; provider: string }[],
  branches: new Map<string, string>(),
  serial: 0,
  push: vi.fn(),
  changes: vi.fn(),
  save: vi.fn<(record: Comparison) => Promise<void>>(),
  snapshot: vi.fn(),
  stop: vi.fn(),
  load: vi.fn(),
  prepare: vi.fn(),
  launch: vi.fn(),
  integrate: vi.fn(),
  archive: vi.fn(),
  acquire: vi.fn(() => vi.fn()),
}));
// Actual product content and controls, with source/RPC fixtures and real theme tokens.
// This does not establish full-shell, live host or installed-device acceptance.
vi.mock("react-native-unistyles", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native-unistyles")>();
  const { lightTheme } = await import("@/styles/theme");
  return {
    ...original,
    StyleSheet: {
      ...original.StyleSheet,
      create: (styles: object | ((theme: Theme) => object)) =>
        typeof styles === "function" ? styles(lightTheme) : styles,
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: Theme) => object) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (theme: Theme) => object } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(lightTheme),
          ...uniProps?.(lightTheme),
        });
      },
  };
});
vi.mock("react-i18next", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-i18next")>();
  const { comparisonEnglish } = await import("./text");
  return {
    ...original,
    useTranslation: () => ({
      t: (key: string, values?: Record<string, string>) => {
        let value: unknown = comparisonEnglish;
        for (const part of key.split(".").slice(1))
          value =
            value && typeof value === "object"
              ? (value as Record<string, unknown>)[part]
              : undefined;
        return typeof value === "string"
          ? value.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => values?.[name] ?? name)
          : key;
      },
    }),
  };
});
vi.mock("expo-router", () => ({
  useRouter: () => ({ canGoBack: () => false, push: fixture.push, replace: vi.fn() }),
}));
vi.mock("@/workspace-tabs/open-supporting-view", () => ({ openWorkspaceChanges: fixture.changes }));
vi.mock("expo-router/react-navigation", () => ({ useIsFocused: () => fixture.focused }));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.compact,
  isCompactBreakpoint: (breakpoint?: string) => breakpoint === "xs" || breakpoint === "sm",
}));
vi.mock("@/components/headers/screen-header", () => ({
  ScreenHeader: ({ left, right }: { left: React.ReactNode; right: React.ReactNode }) => (
    <header>
      {left}
      {right}
    </header>
  ),
}));
vi.mock("@/components/headers/screen-title", () => ({
  ScreenTitle: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));
vi.mock("@/hooks/use-settings", async () => {
  const { DEFAULT_APP_SETTINGS } = await import("@/hooks/use-settings/storage");
  return {
    useAppSettings: () => ({
      settings: { ...DEFAULT_APP_SETTINGS, compareImplementationsEnabled: fixture.enabled },
    }),
  };
});
vi.mock("@/agent-profiles", () => ({ useAgentProfiles: () => ({ profiles: fixture.profiles }) }));
vi.mock("@/features/verification/project-tests", () => ({
  useTestEvidenceStore: (selector: (state: { records: object }) => unknown) =>
    selector({ records: {} }),
  testEvidenceKey: JSON.stringify,
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeSnapshot: () => ({
    client: {},
    connectionStatus: "online",
    authFailureReason: null,
    clientGeneration: 1,
    connectionEpoch: 1,
  }),
  getHostRuntimeStore: () => ({ acquireDirectoryDemand: fixture.acquire }),
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({
      sessions: {
        host: {
          serverInfo: {
            hostname: "My computer",
            permissions: fixture.permissions,
            features: { gitTools: true, workspaceMultiplicity: true },
          },
          projects: new Map([["project", {}]]),
          agents: new Map(),
          workspaces: new Map([
            ["run", { id: "run", projectId: "project", workspaceDirectory: "/worktrees/run" }],
            [
              "target",
              {
                id: "target",
                projectId: "project",
                workspaceDirectory: "/repo",
                projectDisplayName: "My project",
                name: "Current work",
              },
            ],
          ]),
        },
      },
    }),
}));
vi.mock("./runtime", () => ({
  createComparisonPorts: (...args: [unknown, unknown, () => boolean, () => boolean]) => {
    const [, , active, enabled] = args;
    return {
      canRead: active,
      canWrite: () => active() && enabled(),
      providerAllowed: () => true,
      newId: () =>
        `${(++fixture.serial).toString(16).padStart(8, "0")}-0000-4000-8000-000000000000`,
      now: () => "2026-10-23T00:00:00Z",
      storage: { load: fixture.load, save: fixture.save, saveDraft: vi.fn(async () => undefined) },
      snapshot: fixture.snapshot,
      // Match the production adapter's post-RPC authority check, using the actual
      // predicate supplied by ComparisonWorkspace rather than a fixture constant.
      prepare: async (input: Parameters<ComparisonPorts["prepare"]>[0]) => {
        const workspace = await fixture.prepare(input);
        if (!active()) throw new Error("COMPARE_ACCESS_UNAVAILABLE");
        return workspace;
      },
      launch: fixture.launch,
      stop: fixture.stop,
      integrate: fixture.integrate,
      archive: fixture.archive,
    };
  },
}));
vi.mock("./diff", () => ({ ComparisonDiff: () => <div data-testid="fixture-diff" /> }));

beforeEach(() => {
  fixture.enabled = false;
  fixture.focused = true;
  fixture.compact = false;
  fixture.records = [];
  fixture.profiles = [];
  fixture.serial = 0;
  fixture.branches.clear();
  fixture.permissions = ["workspace.read", "workspace.write", "workspace.manage"];
  fixture.load.mockReset().mockImplementation(async () => ({
    records: fixture.records,
    draft: { task: "Retained unsent task", profiles: ["", ""] },
  }));
  fixture.save.mockReset().mockResolvedValue(undefined);
  fixture.launch.mockReset().mockResolvedValue(undefined);
  fixture.prepare
    .mockReset()
    .mockImplementation(async ({ run }: Parameters<ComparisonPorts["prepare"]>[0]) => {
      fixture.branches.set(run.workspaceId, run.branch);
      return { workspaceId: run.workspaceId, cwd: `/worktrees/${run.workspaceId}` };
    });
  fixture.snapshot.mockReset().mockImplementation(async (workspaceId: string) => ({
    head: "a".repeat(40),
    branch: workspaceId === "target" ? "main" : fixture.branches.get(workspaceId),
    dirty: false,
    inProgress: false,
  }));
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function readyToStart() {
  fixture.enabled = true;
  fixture.profiles = [{ id: "profile", name: "Configured profile", provider: "codex" }];
  fixture.load.mockResolvedValue({
    records: [],
    draft: { task: "Try this task twice", profiles: ["profile", "profile"] },
  });
}

it("retires an active page during deferred first preparation without later allocation or cleanup", async () => {
  readyToStart();
  let resolvePreparation!: (workspace: { workspaceId: string; cwd: string }) => void;
  const pending = new Promise<{ workspaceId: string; cwd: string }>((resolve) => {
    resolvePreparation = resolve;
  });
  fixture.prepare.mockImplementationOnce(() => pending);
  const view = render(<ComparisonScreen serverId="host" workspaceId="target" />);
  await expect.element(page.getByTestId("comparison-start")).toBeEnabled();
  await page.getByTestId("comparison-start").click();
  await expect.poll(() => fixture.prepare.mock.calls.length).toBe(1);
  const first = fixture.prepare.mock.calls[0]![0] as Parameters<ComparisonPorts["prepare"]>[0];
  const savedIds = first.comparison.runs.map((run) => [run.workspaceId, run.agentId]);
  expect(fixture.focused).toBe(true);
  view.unmount(); // No focus=false render occurs before teardown.
  resolvePreparation({ workspaceId: first.run.workspaceId, cwd: "/worktrees/already-created" });
  await expect.poll(() => fixture.save.mock.calls.at(-1)?.[0].phase).toBe("unknown");
  const retained = fixture.save.mock.calls.at(-1)![0];
  expect(retained.runs.map((run) => [run.workspaceId, run.agentId])).toEqual(savedIds);
  expect(fixture.prepare).toHaveBeenCalledTimes(1);
  expect(fixture.launch).not.toHaveBeenCalled();
  expect(fixture.stop).not.toHaveBeenCalled();
  expect(fixture.integrate).not.toHaveBeenCalled();
  expect(fixture.archive).not.toHaveBeenCalled();
});

it("keeps the mounted page's normal two-worktree and two-provider path", async () => {
  readyToStart();
  render(<ComparisonScreen serverId="host" workspaceId="target" />);
  await expect.element(page.getByTestId("comparison-start")).toBeEnabled();
  await page.getByTestId("comparison-start").click();
  await expect.poll(() => fixture.save.mock.calls.at(-1)?.[0].phase).toBe("running");
  expect(fixture.prepare).toHaveBeenCalledTimes(2);
  expect(fixture.launch).toHaveBeenCalledTimes(2);
  expect(fixture.stop).not.toHaveBeenCalled();
  expect(fixture.archive).not.toHaveBeenCalled();
});

it("keeps the direct route read-only while off and never creates work", async () => {
  render(<ComparisonScreen serverId="host" workspaceId="target" />);
  await expect.element(page.getByTestId("comparison-read-only")).toBeVisible();
  await expect.element(page.getByText("No saved comparisons for this workspace.")).toBeVisible();
  await expect.element(page.getByTestId("comparison-start")).not.toBeInTheDocument();
  expect(fixture.prepare).not.toHaveBeenCalled();
  expect(fixture.launch).not.toHaveBeenCalled();
});
it("shows usage and clean-base facts before the enabled start action", async () => {
  fixture.enabled = true;
  render(<ComparisonScreen serverId="host" workspaceId="target" />);
  await expect
    .element(
      page.getByText(
        "Two runs use roughly twice the provider usage. Each runs in its own worktree.",
      ),
    )
    .toBeVisible();
  await expect.element(page.getByTestId("comparison-start")).toBeDisabled();
  expect(fixture.prepare).not.toHaveBeenCalled();
  expect(fixture.integrate).not.toHaveBeenCalled();
});
it("denies app-only viewers before reading stored records or mounting the form", async () => {
  fixture.enabled = true;
  fixture.permissions = ["workspace.read"];
  render(<ComparisonScreen serverId="host" workspaceId="target" />);
  await expect
    .element(page.getByText("To use comparisons, open a project on a connected computer you own."))
    .toBeVisible();
  expect(fixture.load).not.toHaveBeenCalled();
  await expect.element(page.getByTestId("comparison-draft")).not.toBeInTheDocument();
});
it("retains saved results while off with no integrate, stop or archive actions", async () => {
  fixture.compact = true;
  const run = {
    workspaceId: "run",
    agentId: "agent",
    branch: "compare-a",
    cwd: null,
    profile: { id: "p", name: "Configured profile", provider: "codex" },
    status: "pending",
    reviewedHead: null,
  };
  fixture.records = [
    {
      version: 1,
      id: "saved",
      task: "Retained comparison task",
      createdAt: "2026-10-23T00:00:00Z",
      baseHead: "a".repeat(40),
      targetBranch: "main",
      phase: "review",
      selected: null,
      runs: [run, { ...run, workspaceId: "other" }],
    },
  ];
  render(<ComparisonScreen serverId="host" workspaceId="target" />);
  await expect.element(page.getByText("Retained comparison task")).toBeVisible();
  await expect.element(page.getByText("Use this one", { exact: true })).not.toBeInTheDocument();
  await expect.element(page.getByText("Stop this run", { exact: true })).not.toBeInTheDocument();
  expect(fixture.archive).not.toHaveBeenCalled();
  expect(fixture.integrate).not.toHaveBeenCalled();
});

it("opens Changes for the selected readable run using its host/workspace identity", async () => {
  const run = {
    workspaceId: "run",
    agentId: "agent",
    branch: "compare-a",
    cwd: "/worktrees/run",
    profile: { id: "p", name: "Configured profile", provider: "codex" },
    status: "idle",
    reviewedHead: null,
  };
  fixture.records = [
    {
      version: 1,
      id: "saved",
      task: "Retained comparison task",
      createdAt: "2026-10-23T00:00:00Z",
      baseHead: "a".repeat(40),
      targetBranch: "main",
      phase: "review",
      selected: null,
      runs: [run, { ...run, workspaceId: "unavailable" }],
    },
  ];
  render(<ComparisonScreen serverId="host" workspaceId="target" />);
  const changes = page.getByRole("button", { name: "Changes", exact: true });
  await expect.element(changes.nth(0)).toBeEnabled();
  await expect.element(changes.nth(1)).toBeDisabled();
  await changes.nth(0).click();
  expect(fixture.changes).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      workspaceKey: "host:run",
      isCompact: false,
    }),
  );
  expect(fixture.push).toHaveBeenCalledOnce();
  expect(fixture.prepare).not.toHaveBeenCalled();
  expect(fixture.launch).not.toHaveBeenCalled();
});
