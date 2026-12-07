import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { openScheduleForm, type ScheduleFormModel } from "@/schedules/schedule-form-model";
import { buildProjectOptionId } from "@/schedules/schedule-project-targets";

const fixture = vi.hoisted(() => ({
  form: null as ScheduleFormModel | null,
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
  useCreateProviderConnection: () => undefined,
  useConnectionModelSelect:
    ({ onSelect }: { onSelect: (provider: string, modelId: string) => void }) =>
    async (provider: string, modelId: string) =>
      onSelect(provider, modelId),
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
    createSchedule: vi.fn(),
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
    const root = createRoot(container);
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
