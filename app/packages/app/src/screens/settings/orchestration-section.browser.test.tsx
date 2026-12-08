import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { darkTheme, lightTheme } from "@/styles/theme";

vi.mock("expo-router", () => ({
  useLocalSearchParams: () => ({}),
  usePathname: () => "/",
  useRouter: () => ({
    push: () => undefined,
    replace: () => undefined,
    back: () => undefined,
    navigate: () => undefined,
    setParams: () => undefined,
    canGoBack: () => false,
  }),
  router: { push: vi.fn(), replace: vi.fn() },
}));
// Provider connection creation belongs to its own feature. This settings fixture
// exercises orchestration selection without mounting that feature's runtime graph.
vi.mock("@/features/connections/direct-provider-connections", async () => ({
  ...(await import("@/features/connections/direct-provider-connections/automatic/use-create-connection")),
  ...(await import("@/features/connections/direct-provider-connections/automatic/models")),
  ...(await import("@/features/connections/direct-provider-connections/automatic/use-model-select")),
  AutomaticKeyOrder: () => null,
  DirectProviderConnections: () => null,
  ProviderKeySetupSheet: () => null,
  verifySavedProviderKey: async () => null,
  ...(await import("@/features/connections/direct-provider-connections/model-browser-groups")),
  ...(await import("@/features/connections/direct-provider-connections/key-sources")),
}));

const fixture = vi.hoisted(() => ({
  connected: true,
  supported: true,
  unlimitedSupported: true,
  modelSelectionSupported: true,
  owner: true,
  themeMode: "light" as "light" | "dark",
  showConnectedComputersBoundary: true,
  config: {
    features: {
      remoteAccess: { orchestration: { enabled: true, minimumRole: "developer" } },
    },
    orchestration: {
      enabled: true,
      orchestrator: { provider: "codex", model: "gpt-5.4-extremely-long-planning-model-name" },
      subAgents: [
        { provider: "codex", model: "gpt-5.4-mini-long-helper-name" },
        { provider: "claude", model: "opus-very-long-helper-model-name" },
      ],
    },
  },
  patchConfig: vi.fn(async () => undefined),
  providerEntries: [
    {
      provider: "codex",
      label: "Codex",
      status: "ready",
      enabled: true,
      models: [
        {
          provider: "codex",
          id: "gpt-5.4-extremely-long-planning-model-name",
          label: "GPT-5.4 Extremely Long Planning Model Name for Large Projects",
        },
        {
          provider: "codex",
          id: "gpt-5.4-mini-long-helper-name",
          label: "GPT-5.4 Mini Long Helper Model Name",
        },
      ],
    },
    {
      provider: "claude",
      label: "Claude",
      status: "ready",
      enabled: true,
      models: [
        {
          provider: "claude",
          id: "opus-very-long-helper-model-name",
          label: "Opus Very Long Helper Model Name",
        },
      ],
    },
  ],
}));

vi.mock("react-native-unistyles", async () => {
  const themes = await import("@/styles/theme");
  const theme = () => (fixture.themeMode === "dark" ? themes.darkTheme : themes.lightTheme);
  const lazy = (styles: unknown) =>
    new Proxy(
      {},
      {
        get: (_target, key) => (styles as (theme: unknown) => object)(theme())[key as never],
        has: (_target, key) => key in (styles as (theme: unknown) => object)(theme()),
        ownKeys: () => Reflect.ownKeys((styles as (theme: unknown) => object)(theme())),
        getOwnPropertyDescriptor: (_target, key) => ({
          ...Object.getOwnPropertyDescriptor((styles as (theme: unknown) => object)(theme()), key),
          configurable: true,
        }),
      },
    );
  return {
    useUnistyles: () => ({ theme: theme(), rt: {} }),
    UnistylesRuntime: { themeName: theme().colorScheme, setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: unknown) => (typeof styles === "function" ? lazy(styles) : styles),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: unknown) => object) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (theme: unknown) => object } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
  };
});
vi.mock("lucide-react-native", async () => {
  const reactModule = await import("react");
  const actual = await vi.importActual<Record<string, unknown>>("lucide-react-native");
  return {
    ...actual,
    X: ({ size = 16, color = "currentColor" }: { size?: number; color?: string }) =>
      reactModule.createElement(
        "svg",
        { width: size, height: size, viewBox: "0 0 20 20", stroke: color },
        reactModule.createElement("path", { d: "M4 4l12 12M16 4L4 16" }),
      ),
  };
});

vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../test-stubs/host-runtime")),
  useHosts: () => [
    { serverId: "host", label: "Robinson's very long computer name for shared work" },
  ],
  useHostRuntimeIsConnected: () => fixture.connected,
  useHostRuntimeClient: () => null,
}));
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/host-features")>()),
  useHostFeature: () => fixture.supported,
}));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/stores/session-store")>()),
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({
      sessions: {
        host: {
          serverInfo: {
            permissions: fixture.owner ? ["daemon.manage"] : [],
            features: {
              multitaskDispatch: fixture.supported,
              multitaskUnlimitedConcurrency: fixture.supported && fixture.unlimitedSupported,
              multitaskModelSelection: fixture.modelSelectionSupported,
            },
          },
        },
      },
    }),
}));
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({
    config: fixture.config,
    isLoading: false,
    patchConfig: fixture.patchConfig,
  }),
}));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  fetchProvidersSnapshot: async () => ({ entries: fixture.providerEntries }),
  useProvidersSnapshot: () => ({
    entries: fixture.providerEntries,
    isLoading: false,
    isFetching: false,
    isRefreshing: false,
    refetchIfStale: vi.fn(),
    refresh: vi.fn(async () => undefined),
  }),
}));
vi.mock("@/features/remote-routes/host-remote-access-policy/viewer-grants", () => ({
  ViewerDesktopGrants: () => null,
}));
vi.mock("@/components/model-browser", () => ({
  MODEL_PICKER_HEADING_HEIGHT: 28,
  MODEL_PICKER_ROW_HEIGHT: 36,
  ModelBrowserLoadingState: () => null,
  ModelBrowserNoProviders: () => null,
  ModelBrowserRow: () => null,
  ModelBrowserSectionHeading: () => null,
  ModelRow: () => null,
  ModelSearchNoMatches: () => null,
  ProviderErrorEmptyState: () => null,
  ModelBrowser: () => null,
  ModelProviderGlyph: () => null,
  useModelBrowser: ({ selectedModel }: { selectedModel: string }) => ({
    selectedModelLabel: selectedModel || "Choose model",
    triggerLabel: selectedModel || "Choose model",
    prepareToOpen: () => undefined,
    reset: () => undefined,
    desktopFixedHeight: 320,
    header: null,
    isProviderView: false,
    providers: [],
  }),
}));
vi.mock("@/features/cross-host/cross-host-orchestration", async () => {
  const reactModule = await import("react");
  return {
    CrossHostOrchestrationSubsection: () =>
      fixture.showConnectedComputersBoundary
        ? reactModule.createElement(
            "div",
            { "data-testid": "connected-computers-owner" },
            "Connected computers and Run a task",
          )
        : null,
  };
});
vi.mock("react-i18next", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("react-i18next");
  const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
  return {
    ...actual,
    useTranslation: () => ({
      t: (key: string, values?: Record<string, string>) => {
        const value = key
          .split(".")
          .reduce<unknown>(
            (node, part) =>
              node && typeof node === "object"
                ? (node as Record<string, unknown>)[part]
                : undefined,
            en,
          );
        if (typeof value !== "string") return values?.defaultValue ?? key;
        return value.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => values?.[name] ?? "");
      },
    }),
  };
});

import { OrchestrationSection } from "./orchestration-section";
import { KeyboardActionDispatcherProvider } from "@/keyboard/keyboard-action-dispatcher-context";
import { HostRemoteAccessPolicy } from "@/features/remote-routes/host-remote-access-policy";
import { CrossHostOrchestrationSubsection } from "@/features/cross-host/cross-host-orchestration";

const savedConfig = structuredClone(fixture.config);
let root: ReturnType<typeof createRoot> | null = null;
let container: HTMLDivElement | null = null;

async function renderSection(width = 1280, scheme: "light" | "dark" = "light") {
  await page.viewport(width, 900);
  fixture.themeMode = scheme;
  const theme = scheme === "dark" ? darkTheme : lightTheme;
  document.body.style.margin = "0";
  document.body.style.backgroundColor = theme.colors.surface0;
  container = document.createElement("div");
  container.style.boxSizing = "border-box";
  container.style.width = "100%";
  container.style.maxWidth = "760px";
  container.style.margin = "0 auto";
  container.style.padding = width <= 390 ? "16px" : "24px";
  container.style.color = theme.colors.foreground;
  document.body.append(container);
  root = createRoot(container);
  // Model configuration, connected computers and Permissions now have separate
  // settings owners. Compose those actual owners explicitly in this fixture.
  await act(async () =>
    root!.render(
      <KeyboardActionDispatcherProvider>
        <OrchestrationSection serverId="host" />
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Robinson's very long computer name for shared work"
          capabilities={["orchestration"]}
          variant="orchestration"
        />
        <CrossHostOrchestrationSubsection primaryServerId="host" disabled={false} />
      </KeyboardActionDispatcherProvider>,
    ),
  );
}

afterEach(async () => {
  await act(async () => root?.unmount());
  // The shared select menu owns an exit portal; let its actual teardown settle.
  await vi.waitFor(() =>
    expect(document.querySelector('[data-testid="orchestration-concurrency-custom"]')).toBeNull(),
  );
  root = null;
  container?.remove();
  container = null;
  fixture.connected = true;
  fixture.supported = true;
  fixture.unlimitedSupported = true;
  fixture.modelSelectionSupported = true;
  fixture.owner = true;
  fixture.showConnectedComputersBoundary = true;
  fixture.config = structuredClone(savedConfig);
  fixture.patchConfig.mockClear();
  document.body.style.margin = "";
});

test("owner can reach policy, orchestrator Clear, sub-agent removal and connected computers", async () => {
  await renderSection();
  await expect.element(page.getByText("Cross-computer tasks", { exact: true })).toBeVisible();
  await expect.element(page.getByText("Model orchestration", { exact: true })).toBeVisible();
  await expect.element(page.getByTestId("orchestration-clear-orchestrator")).toBeVisible();
  await expect.element(page.getByTestId("connected-computers-owner")).toBeVisible();
  expect(container?.textContent).toContain("One model plans and hands parts of the work");
  expect(container?.textContent).toContain("GPT-5.4 Mini Long Helper Model Name");
  await page.getByTestId("orchestration-clear-orchestrator").click();
  expect(fixture.patchConfig).toHaveBeenCalledWith({ orchestration: { orchestrator: null } });
  await page
    .getByTestId("orchestration-remove-sub-agent-codex-gpt-5.4-mini-long-helper-name")
    .click();
  expect(fixture.patchConfig).toHaveBeenCalledWith({
    orchestration: {
      subAgents: [{ provider: "claude", model: "opus-very-long-helper-model-name" }],
    },
  });
});

test("saves a worker limit without changing saved helper models", async () => {
  fixture.unlimitedSupported = false;
  await renderSection();
  await page.getByTestId("orchestration-worker-limit").click();
  await page.getByTestId("orchestration-worker-limit-2").click();
  expect(fixture.patchConfig).toHaveBeenCalledWith({ orchestration: { maxWorkers: 2 } });
});

test("defaults to no limit and saves a custom concurrency above ten", async () => {
  await renderSection();
  await expect
    .element(page.getByTestId("orchestration-worker-limit"))
    .toHaveTextContent("No limit");
  await page.getByTestId("orchestration-worker-limit").click();
  await page.getByTestId("orchestration-concurrency-custom").click();
  await page.getByTestId("orchestration-concurrency-input").fill("25");
  await page.getByTestId("orchestration-concurrency-save").click();
  expect(fixture.patchConfig).toHaveBeenCalledWith({ orchestration: { maxConcurrentWorkers: 25 } });
  await page.getByTestId("orchestration-worker-limit").click();
  await page.getByTestId("orchestration-concurrency-unlimited").click();
  expect(fixture.patchConfig).toHaveBeenCalledWith({
    orchestration: { maxConcurrentWorkers: null },
  });
});

test("invalid concurrency stays editable and cannot submit an older valid number", async () => {
  await renderSection();
  await page.getByTestId("orchestration-worker-limit").click();
  await page.getByTestId("orchestration-concurrency-custom").click();
  for (const value of ["", "0", "-1", "1.5", "9007199254740992"]) {
    await page.getByTestId("orchestration-concurrency-input").fill(value);
    await expect.element(page.getByTestId("orchestration-concurrency-save")).toBeDisabled();
    await expect
      .element(page.getByTestId("orchestration-concurrency-editor-error"))
      .toHaveTextContent("Enter a positive whole number.");
  }
  expect(fixture.patchConfig).not.toHaveBeenCalled();
});

test("a failed save preserves the custom concurrency for retry", async () => {
  fixture.patchConfig.mockRejectedValueOnce(new Error("Computer disconnected"));
  await renderSection();
  await page.getByTestId("orchestration-worker-limit").click();
  await page.getByTestId("orchestration-concurrency-custom").click();
  await page.getByTestId("orchestration-concurrency-input").fill("25");
  await page.getByTestId("orchestration-concurrency-save").click();
  await expect.element(page.getByTestId("orchestration-concurrency-input")).toHaveValue("25");
  await expect.element(page.getByTestId("orchestration-concurrency-save")).toBeEnabled();
  await page.getByTestId("orchestration-concurrency-save").click();
  expect(fixture.patchConfig).toHaveBeenCalledTimes(2);
  expect(fixture.patchConfig).toHaveBeenLastCalledWith({
    orchestration: { maxConcurrentWorkers: 25 },
  });
});

test("off with no sub-agents keeps saved choices editable and explains use", async () => {
  fixture.config = {
    ...structuredClone(savedConfig),
    orchestration: {
      enabled: false,
      orchestrator: savedConfig.orchestration.orchestrator,
      subAgents: [],
    },
  };
  await renderSection();
  expect(container?.textContent).toContain("Orchestration is off.");
  expect(container?.textContent).toContain("Models that can take parts of the work.");
  expect(container?.querySelectorAll('[data-testid^="orchestration-sub-agent-"]')).toHaveLength(0);
  await expect.element(page.getByTestId("orchestration-clear-orchestrator")).toBeEnabled();
  await page.getByTestId("orchestration-enabled-switch").click();
  expect(fixture.patchConfig).toHaveBeenCalledWith({ orchestration: { enabled: true } });
});

test("non-owner and older host keep policy explanation without hiding model choices", async () => {
  fixture.owner = false;
  await renderSection();
  expect(container?.textContent).toContain("Only people with Full Access can change this.");
  await expect.element(page.getByTestId("host-remote-access-enabled-orchestration")).toBeDisabled();
  await act(async () => root!.unmount());
  container?.remove();
  root = null;
  container = null;
  fixture.owner = true;
  fixture.supported = false;
  await renderSection();
  expect(document.body.textContent).toContain(
    "Update this computer's Amble host to set a worker limit.",
  );
  expect(document.querySelector('[data-testid="orchestration-worker-limit"]')).toBeNull();
  await expect.element(page.getByText("older version", { exact: false })).toBeVisible();
  await expect.element(page.getByTestId("orchestration-enabled-switch")).toBeVisible();
});

for (const scheme of ["light", "dark"] as const) {
  for (const width of [1280, 390, 320]) {
    test(`orchestration settings fit ${width}px in ${scheme}`, async () => {
      // The connected-computer owner is covered by its own browser suite.
      // These captures show the two cards changed here.
      fixture.showConnectedComputersBoundary = false;
      await renderSection(width, scheme);
      await expect
        .element(page.getByTestId("host-remote-access-owner-only-orchestration"))
        .toBeVisible();
      expect(container?.textContent).toContain(
        "Let remote agents split up work and run agents on this computer",
      );
      expect(container?.textContent).toContain(
        "People you've connected can always work here directly; this only affects agents.",
      );
      // The Developer role is retired: the threshold is Full Access only, and a stored
      // Developer threshold is read as Full Access.
      expect(container?.textContent).not.toContain("Whose agents can do this");
      expect(
        container?.querySelector('[data-testid="host-remote-access-owner-only-orchestration"]')
          ?.textContent,
      ).toBe("Full Access");
      expect(
        container
          ?.querySelector('[data-testid="host-remote-access-enabled-orchestration"]')
          ?.getAttribute("aria-checked"),
      ).toBe("true");
      await expect.element(page.getByTestId("orchestration-enabled-switch")).toBeVisible();
      await expect.element(page.getByTestId("orchestration-clear-orchestrator")).toBeVisible();
      const workerHint = container!.querySelector<HTMLElement>(
        '[data-testid="orchestration-worker-limit-field-hint"]',
      )!;
      expect(workerHint.scrollWidth).toBeLessThanOrEqual(workerHint.clientWidth + 1);
      expect(workerHint.getBoundingClientRect().right).toBeLessThanOrEqual(
        container!.getBoundingClientRect().right,
      );
      expect(container!.scrollWidth).toBeLessThanOrEqual(container!.clientWidth + 1);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1);
      await page.screenshot({
        path: `../../../output/multitask-execution-20261009/model-policy-${scheme}-${width}.png`,
      });
      await page.getByTestId("orchestration-worker-limit").click();
      await page.getByTestId("orchestration-concurrency-custom").click();
      await page.getByTestId("orchestration-concurrency-input").fill("25");
      await expect.element(page.getByTestId("orchestration-concurrency-save")).toBeEnabled();
      expect(container!.scrollWidth).toBeLessThanOrEqual(container!.clientWidth + 1);
      await page.screenshot({
        path: `../../../output/multitask-execution-20261009/concurrency-editor-${scheme}-${width}.png`,
      });
    });
  }
}

test("model choice switch is off by default, shows its cost hint and saves only on toggle", async () => {
  await renderSection();
  const toggle = page.getByTestId("orchestration-auto-select-models-switch");
  await expect.element(toggle).toBeVisible();
  await expect.element(toggle).toHaveAttribute("aria-checked", "false");
  expect(container?.textContent).toContain("Choose models per task");
  expect(container?.textContent).toContain(
    "May use a bit more of the orchestrator's usage for extra planning.",
  );
  expect(fixture.patchConfig).not.toHaveBeenCalled();
  await toggle.click();
  expect(fixture.patchConfig).toHaveBeenCalledWith({ orchestration: { autoSelectModels: true } });
});

test("model choice switch is hidden on a host without the capability", async () => {
  fixture.modelSelectionSupported = false;
  await renderSection();
  await expect.element(page.getByTestId("orchestration-worker-limit")).toBeVisible();
  expect(
    container?.querySelector('[data-testid="orchestration-auto-select-models-switch"]'),
  ).toBeNull();
});
