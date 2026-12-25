import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { openScheduleForm, type ScheduleFormModel } from "@/schedules/schedule-form-model";
import { buildProjectOptionId } from "@/schedules/schedule-project-targets";

const fixture = vi.hoisted(() => ({
  form: null as ScheduleFormModel | null,
  createSchedule: null as null | ((input: unknown) => Promise<void>),
  empty: [],
  preferences: {},
}));
// The global Gorhom test stub renders no compact sheet. Exercise the real desktop
// modal at both widths; native compact-sheet acceptance remains with device E2E.
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => false,
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme: theme } = await import("@/styles/theme");
  const responsive = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(responsive);
    if (!value || typeof value !== "object") return value;
    const record = value as Record<string, unknown>;
    if ("xs" in record || "md" in record)
      return responsive(window.innerWidth < 500 ? record.xs : (record.md ?? record.xs));
    return Object.fromEntries(Object.entries(record).map(([key, item]) => [key, responsive(item)]));
  };
  return {
    StyleSheet: {
      create: (styles: unknown) => {
        const definitions = typeof styles === "function" ? styles(theme) : styles;
        return new Proxy({}, { get: (_target, key) => responsive(definitions[key as never]) });
      },
    },
    useUnistyles: () => ({ theme, rt: { breakpoint: window.innerWidth < 500 ? "xs" : "md" } }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: unknown) => object) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (theme: unknown) => object } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme),
          ...uniProps?.(theme),
        });
      },
  };
});
vi.mock("@/hooks/use-settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-settings")>()),
  useAppSettings: () => ({
    settings: { managerViewEnabled: true },
    updateSettings: vi.fn(),
  }),
}));
vi.mock("@/hooks/use-projects", () => ({ useProjects: () => ({ projects: fixture.empty }) }));
vi.mock("@/hooks/use-aggregated-agents", () => ({
  useAggregatedAgents: () => ({ agents: fixture.empty }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => fixture.empty,
  useHostRuntimeClient: () => null,
  isHostRuntimeConnected: () => false,
  useHostRuntimeIsConnected: () => false,
  useHostRuntimeSnapshot: () => null,
  useHostRuntimeConnectionStatus: () => "offline",
  useHostRuntimeConnectionStatuses: () => new Map(),
  useHostRuntimeLastError: () => null,
  getHostRuntimeStore: () => ({
    getSnapshot: () => null,
    getVersion: () => 0,
    subscribeAll: () => () => {},
  }),
}));
vi.mock("@/components/provider-icons", () => ({
  SvgIcon: () => null,
  useProviderIcon: () => () => null,
  getProviderIcon: () => () => null,
}));
vi.mock("@/features/connections/direct-provider-connections", async () => ({
  ...(await import("@/features/connections/direct-provider-connections/model-browser-groups")),
  ...(await import("@/features/connections/direct-provider-connections/automatic/models")),
  ...(await import("@/features/connections/direct-provider-connections/automatic/use-model-select")),
  useCreateProviderConnection: () => undefined,
}));
vi.mock("expo-router", () => ({
  router: { push: vi.fn(), navigate: vi.fn(), replace: vi.fn() },
  usePathname: () => "/",
  useLocalSearchParams: () => ({}),
  useRouter: () => ({ push: vi.fn(), navigate: vi.fn() }),
}));
vi.mock("@/hooks/use-form-preferences", async (original) => ({
  ...(await original<typeof import("@/hooks/use-form-preferences")>()),
  useFormPreferences: () => ({ preferences: fixture.preferences, updatePreferences: vi.fn() }),
}));
vi.mock("@/hooks/use-schedule-mutations", () => ({
  useScheduleMutations: () => ({
    createSchedule: async (input: unknown) => fixture.createSchedule?.(input),
    updateSchedule: vi.fn(),
    isCreating: false,
    isUpdating: false,
  }),
}));
vi.mock("@/schedules/use-schedule-form-model", () => ({
  useScheduleFormModel: () => fixture.form,
}));
vi.mock("@/schedules/use-schedule-form-provider-snapshot", () => ({
  useScheduleFormProviderSnapshot: () => ({
    isLoading: false,
    isFetching: false,
    isRefreshing: false,
    refetchIfStale: vi.fn(),
    refresh: vi.fn(),
  }),
}));
vi.mock("@/agent-profiles", () => ({
  useAgentProfilePicker: () => null,
  AgentProfileGlyph: () => null,
}));

import { ScheduleFormSheet } from "./schedule-form-sheet";

vi.stubGlobal("React", React);
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

for (const width of [1280, 320]) {
  test(`desktop schedule footer explains the missing project and preserves its draft at ${width}px`, async () => {
    await page.viewport(width, 900);
    await i18n.changeLanguage("en");
    const optionId = buildProjectOptionId("host", "project");
    fixture.form = openScheduleForm({
      mode: "create",
      hosts: [{ serverId: "host", label: "This computer", supportsWorkspaceMultiplicity: false }],
      defaults: {
        serverId: "host",
        preferences: {},
        projectTargets: [
          {
            optionId,
            serverId: "host",
            serverName: "This computer",
            projectViewKey: "project",
            projectName: "Project",
            cwd: "/project",
            isGit: false,
            workspaces: [],
          },
        ],
      },
    });
    fixture.form.setPrompt("Keep my task draft");
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRegistriesRoot(container);
    const onClose = vi.fn();
    try {
      await act(async () =>
        root.render(<ScheduleFormSheet visible mode="create" serverId="host" onClose={onClose} />),
      );
      await expect
        .element(page.getByText("Choose a project to create this schedule."))
        .toBeVisible();
      await expect.element(page.getByTestId("schedule-form-submit")).toBeDisabled();
      await page.screenshot({
        path: `../../../../../../output/ui-audit-truthful-status-20261012/schedule-blocker-${width}.png`,
      });
      await act(async () => {
        fixture.form!.setProject(optionId, { label: "Project" });
        fixture.form!.applyProviderSnapshot("host", {
          entries: [
            {
              provider: "mock",
              label: "Mock",
              enabled: true,
              status: "ready",
              models: [{ provider: "mock", id: "model", label: "Model" }],
              modes: [],
            },
          ],
        });
        fixture.form!.setModel("mock", "model");
      });
      await expect
        .element(page.getByText("Your computer must be available when the task runs."))
        .toBeVisible();
      await expect.element(page.getByTestId("schedule-form-submit")).toBeEnabled();
      await page.screenshot({
        path: `../../../../../../output/ui-audit-truthful-status-20261012/schedule-valid-${width}.png`,
      });
      expect(fixture.form.getState().prompt).toBe("Keep my task draft");
      await expect
        .element(page.getByTestId("schedule-prompt-input"))
        .toHaveValue("Keep my task draft");
    } finally {
      await act(async () => root.unmount());
      fixture.form.close();
      container.remove();
    }
  });
}

function openRunOnForm(supportsBotRunTarget: boolean) {
  const optionId = buildProjectOptionId("host", "project");
  const form = openScheduleForm({
    mode: "create",
    hosts: [
      {
        serverId: "host",
        label: "This computer",
        supportsWorkspaceMultiplicity: false,
        supportsBotRunTarget,
      },
    ],
    defaults: {
      serverId: "host",
      preferences: {},
      projectTargets: [
        {
          optionId,
          serverId: "host",
          serverName: "This computer",
          projectViewKey: "project",
          projectName: "Project",
          cwd: "/project",
          isGit: false,
          workspaces: [],
        },
      ],
    },
  });
  form.setPrompt("Check the inbox");
  form.setProject(optionId, { label: "Project" });
  form.applyProviderSnapshot("host", {
    entries: [
      {
        provider: "mock",
        label: "Mock",
        enabled: true,
        status: "ready",
        models: [{ provider: "mock", id: "model", label: "Model" }],
        modes: [],
      },
    ],
  });
  form.setModel("mock", "model");
  return form;
}

for (const [supported, allowed, shown] of [
  [true, true, true],
  [false, true, false],
  [true, false, false],
] as const) {
  test(`a Bot schedule offers Run on only when the host runs Bots in Cloud (host ${supported}, Bot form ${allowed})`, async () => {
    await page.viewport(1280, 900);
    await i18n.changeLanguage("en");
    fixture.form = openRunOnForm(supported);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRegistriesRoot(container);
    try {
      await act(async () =>
        root.render(
          <ScheduleFormSheet
            visible
            mode="create"
            serverId="host"
            onClose={vi.fn()}
            allowBotRunOn={allowed}
          />,
        ),
      );
      await expect.element(page.getByTestId("schedule-form-submit")).toBeEnabled();
      const trigger = page.getByTestId("schedule-run-on-trigger");
      if (shown) await expect.element(trigger).toBeVisible();
      else expect(trigger.query()).toBeNull();
    } finally {
      await act(async () => root.unmount());
      fixture.form.close();
      container.remove();
    }
  });
}

test("a schedule set to Run on Amble Cloud is created for Cloud, and a local one says nothing", async () => {
  await page.viewport(1280, 900);
  await i18n.changeLanguage("en");
  const created: unknown[] = [];
  fixture.createSchedule = async (input) => void created.push(input);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    for (const runOn of ["cloud", "local"] as const) {
      fixture.form = openRunOnForm(true);
      await act(async () =>
        root.render(
          <ScheduleFormSheet
            key={runOn}
            visible
            mode="create"
            serverId="host"
            onClose={vi.fn()}
            allowBotRunOn
          />,
        ),
      );
      await act(async () => fixture.form!.setRunOn({ type: runOn }));
      if (runOn === "cloud")
        await expect.element(page.getByText("Amble Cloud", { exact: true })).toBeVisible();
      await page.getByTestId("schedule-form-submit").click();
      await vi.waitFor(() => expect(created).toHaveLength(runOn === "cloud" ? 1 : 2));
      fixture.form.close();
    }
    expect(created[0]).toMatchObject({ runOn: { type: "cloud" } });
    // A local run leaves placement to the host default: it never names Cloud.
    expect(created[1]).not.toHaveProperty("runOn");
  } finally {
    fixture.createSchedule = null;
    await act(async () => root.unmount());
    container.remove();
  }
});
