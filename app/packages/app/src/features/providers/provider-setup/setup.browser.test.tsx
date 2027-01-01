import { createRegistriesRoot } from "@/core-actions/testing";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";

import { Text, View } from "react-native";
import { expect, test, vi } from "vitest";
import type { ProviderSetupState } from "@getpaseo/protocol/provider-setup";
import { AdaptiveModalSheet, SheetHeaderView } from "@/components/adaptive-modal-sheet";
import type { Theme } from "@/styles/theme";
import { ProviderSetupContent } from "./content";
import { ProviderSetupSheet } from "./index";
import { InstallationHelp } from "./installation-help";
import { useAgentFormState } from "@/hooks/use-agent-form-state";

const setup = vi.hoisted(() => ({
  client: {
    setupProvider: vi.fn(),
    restartServer: vi.fn(),
    // The agent form mirrors the host's hidden models from its daemon config.
    getDaemonConfig: vi.fn(async () => ({ config: {} })),
  },
  refresh: vi.fn(),
  installed: undefined as (() => Promise<void>) | undefined,
  installationProvider: "",
  install: vi.fn(async () => {}),
  savedPreferences: {
    provider: "opencode",
    providerPreferences: { opencode: { model: "saved-model" } },
  },
  savePreferences: vi.fn(),
  entries: [] as {
    provider: string;
    label?: string;
    cliAccountSource?: "codex";
    directKeySource?: string;
    status: string;
    enabled?: boolean;
    models: { id: string; label: string }[];
  }[],
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({
    getSnapshot: () => null,
    subscribe: () => () => {},
    getClient: () => null,
  }),
  isHostRuntimeConnected: () => true,
  useHostRuntimeClient: () => setup.client,
  useHostRuntimeIsConnected: () => true,
}));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({ entries: setup.entries, refresh: setup.refresh }),
}));
vi.mock("@/hooks/use-form-preferences", async (original) => ({
  ...(await original<typeof import("@/hooks/use-form-preferences")>()),
  useFormPreferences: () => ({
    preferences: setup.savedPreferences,
    isLoading: false,
    updatePreferences: setup.savePreferences,
  }),
}));
vi.mock("@/runtime/host-features", async (original) => ({
  ...(await original<typeof import("@/runtime/host-features")>()),
  useHostFeature: () => false,
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ push() {} }) }));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: vi.fn(async () => {}) }));
vi.mock("./local-model-guide", () => ({
  useLocalModels: () => ({ open: () => {}, sheets: null }),
}));
vi.mock("./use-installation", () => ({
  useProviderInstallation: (_host: string, provider: string, installed: () => Promise<void>) => {
    setup.installed = installed;
    setup.installationProvider = provider;
    return {
      canInstall: true,
      installing: false,
      activating: false,
      message: "",
      error: "",
      retryAvailable: false,
      dismissError: () => {},
      install: setup.install,
      cancel: async () => {},
    };
  },
}));

const appearance = vi.hoisted(() => ({ scheme: "dark" as "dark" | "light", scale: 1 }));
vi.mock("react-i18next", async (original) => ({
  ...(await original<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet } = await import("react-native");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const currentTheme = () => {
    const theme = appearance.scheme === "light" ? lightTheme : darkTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, value]) => [key, value * appearance.scale]),
      ) as Theme["fontSize"],
    };
  };
  return {
    StyleSheet: {
      ...StyleSheet,
      create: (factory: Record<string, unknown> | ((theme: Theme) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (typeof factory === "function" ? factory(currentTheme()) : factory)[key],
          },
        ),
    },
    useUnistyles: () => ({
      theme: currentTheme(),
      rt: { breakpoint: window.innerWidth < 720 ? "sm" : "md" },
    }),
    withUnistyles: (Component: React.ElementType, mappedProps?: (theme: Theme) => object) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: Theme) => object;
        [key: string]: unknown;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mappedProps?.(currentTheme()),
          ...uniProps?.(currentTheme()),
        });
      },
  };
});

const noop = () => {};
const done = async () => {};
const setupHeader = { title: "Set up OpenCode" };
const connectedState = {
  installed: true,
  auth: "authenticated" as const,
  login: "idle" as const,
  canLogin: true,
  instructions: "Account connected.",
};

const missingState = {
  ...connectedState,
  installed: false,
  auth: "unknown" as const,
  canLogin: false,
};
const failedState = { ...missingState, installUrl: "https://example.test/official-setup" };
const modelState: ProviderSetupState = {
  ...connectedState,
  auth: "unknown",
  installUrl: "https://example.com/setup",
};

test.each(["dark", "light"] as const)(
  "OpenCode installation completion reaches Done in the real %s desktop sheet without restart",
  async (scheme) => {
    const { page } = await import("vitest/browser");
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    appearance.scheme = scheme;
    appearance.scale = 1;
    await page.viewport(960, 720);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRegistriesRoot(container);
    let settle!: (value: ProviderSetupState) => void;
    setup.entries = [];
    setup.client.setupProvider
      .mockReset()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            settle = resolve;
          }),
      )
      .mockResolvedValue(modelState);
    setup.client.restartServer.mockReset();
    setup.refresh.mockReset().mockImplementation(async () => {
      setup.entries = [
        {
          provider: "opencode",
          status: "ready",
          models: [{ id: "free-model", label: "Free starter model" }],
        },
      ];
    });
    try {
      await act(async () =>
        root.render(<ProviderSetupSheet serverId="host" provider="opencode" onClose={noop} />),
      );
      await act(async () => setup.installed?.());
      expect(setup.client.setupProvider).toHaveBeenCalledTimes(1);
      expect(setup.refresh).not.toHaveBeenCalled();
      await act(async () => settle(missingState));
      await expect.element(page.getByRole("button", { name: "Done", exact: true })).toBeVisible();
      await expect.element(page.getByText("1 model loaded", { exact: true })).toBeVisible();
      await expect.element(page.getByText("Free starter model", { exact: true })).toBeVisible();
      expect(setup.client.setupProvider).toHaveBeenCalledTimes(2);
      expect(setup.refresh).toHaveBeenCalledExactlyOnceWith(["opencode"]);
      expect(setup.client.restartServer).not.toHaveBeenCalled();
      expect(
        page.getByRole("button", { name: "Restart host to reload models" }).query(),
      ).toBeNull();
      await page.screenshot({
        path: `../../../../../../../output/opencode-first-install-20261017/ready-${scheme}.png`,
      });
    } finally {
      act(() => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);
function panelBackground(theme: Theme) {
  return { backgroundColor: theme.colors.surface2 };
}

test.each([
  { width: 320, scheme: "dark" as const },
  { width: 320, scheme: "light" as const },
  { width: 960, scheme: "dark" as const },
  { width: 960, scheme: "light" as const },
])("post-install startup is readable at $width/$scheme", async ({ width, scheme }) => {
  const { page } = await import("vitest/browser");
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  appearance.scheme = scheme;
  appearance.scale = 1.25;
  await page.viewport(width, 720);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const check = vi.fn(async () => {});
  const restartHost = vi.fn(async () => {});
  const onClose = vi.fn();
  const content = (
    <ProviderSetupContent
      provider="opencode"
      providerName="OpenCode with a long saved connection name"
      state={modelState}
      busy={false}
      error="An earlier catalog request failed"
      models="failed"
      loadedModels={[]}
      startup="waiting"
      restart={false}
      client
      check={check}
      restartHost={restartHost}
      setRestart={noop}
      onClose={onClose}
      openExternalUrl={done}
      setError={noop}
    />
  );
  try {
    const { darkTheme, lightTheme } = await import("@/styles/theme");
    const background = panelBackground(scheme === "dark" ? darkTheme : lightTheme);
    await act(async () =>
      root.render(
        width < 720 ? (
          <View style={background}>
            <SheetHeaderView header={setupHeader} onClose={onClose} />
            {content}
          </View>
        ) : (
          <AdaptiveModalSheet
            visible
            onClose={onClose}
            header={setupHeader}
            desktopMaxWidth={520}
            snapPoints={["75%"]}
            scrollable={false}
            desktopHeight="auto"
          >
            {content}
          </AdaptiveModalSheet>
        ),
      ),
    );
    await expect
      .element(
        page.getByText("Starting OpenCode with a long saved connection name…", { exact: true }),
      )
      .toBeVisible();
    expect(container.textContent).not.toContain("An earlier catalog request failed");
    expect(page.getByRole("button", { name: "Check again", exact: true }).query()).toBeNull();
    expect(page.getByRole("button", { name: "Restart host to reload models" }).query()).toBeNull();
    expect(document.body.scrollWidth).toBeLessThanOrEqual(width);
    expect(check).not.toHaveBeenCalled();
    expect(restartHost).not.toHaveBeenCalled();
    await page.screenshot({
      path: `../../../../../../../output/v019-release/fixes/model-check/startup-${width}-${scheme}.png`,
    });
    await page.getByRole("button", { name: /close/i }).click();
    expect(onClose).toHaveBeenCalledOnce();
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("OpenCode completed setup keeps its notice, saved model and loaded models through About", async () => {
  const { page } = await import("vitest/browser");
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  appearance.scheme = "dark";
  appearance.scale = 1;
  await page.viewport(960, 720);
  setup.entries = [
    {
      provider: "opencode",
      enabled: true,
      status: "ready",
      models: [
        { id: "default-model", label: "Default model" },
        { id: "saved-model", label: "My saved model" },
      ],
    },
  ];
  setup.client.setupProvider.mockReset().mockResolvedValue(modelState);
  setup.client.restartServer.mockReset();
  setup.refresh.mockReset().mockResolvedValue(undefined);
  setup.install.mockClear();
  setup.savePreferences.mockReset().mockResolvedValue(setup.savedPreferences);
  const savedPreferences = JSON.stringify(setup.savedPreferences);
  const onClose = vi.fn();
  const onReady = vi.fn(async () => {});
  function ReadySetup() {
    const form = useAgentFormState({ serverId: "host", workingDir: "/notice-review" });
    return (
      <>
        <Text testID="saved-opencode-model">
          {form.selectedProvider}/{form.selectedModel}
        </Text>
        <ProviderSetupSheet
          serverId="host"
          provider="opencode"
          onClose={onClose}
          onReady={onReady}
        />
      </>
    );
  }
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={new QueryClient()}>
          <ReadySetup />
        </QueryClientProvider>,
      ),
    );
    await expect.element(page.getByRole("button", { name: "Done", exact: true })).toBeVisible();
    await expect.element(page.getByTestId("opencode-data-notice")).toBeVisible();
    await expect
      .element(page.getByTestId("saved-opencode-model"))
      .toHaveTextContent("opencode/saved-model");
    const loadedModels = page.getByTestId("provider-setup-models").element();
    expect(loadedModels.textContent).toContain("My saved model");
    const checkCount = setup.client.setupProvider.mock.calls.length;
    const refreshCount = setup.refresh.mock.calls.length;
    await page.getByRole("button", { name: "About OpenCode", exact: true }).click();
    await expect
      .element(page.getByTestId("opencode-information"))
      .toHaveTextContent(
        "Amble is not affiliated with, sponsored by, or endorsed by OpenCode or Anomaly.",
      );
    const { openExternalUrl } = await import("@/utils/open-external-url");
    vi.mocked(openExternalUrl).mockResolvedValueOnce(undefined);
    await page
      .getByTestId("opencode-information")
      .getByRole("link", { name: "License", exact: true })
      .click();
    expect(openExternalUrl).toHaveBeenLastCalledWith(
      "https://github.com/anomalyco/opencode/blob/a517687fde98a7329ada3ae644a01a9fc6c4e99e/LICENSE",
    );
    await page.getByTestId("opencode-information").getByRole("button", { name: /close/i }).click();
    await expect.poll(() => page.getByTestId("opencode-information").query()).toBeNull();
    await expect.element(page.getByRole("button", { name: "Done", exact: true })).toBeVisible();
    await expect.element(page.getByTestId("opencode-data-notice")).toBeVisible();
    await expect
      .element(page.getByTestId("saved-opencode-model"))
      .toHaveTextContent("opencode/saved-model");
    expect(page.getByTestId("provider-setup-models").element()).toBe(loadedModels);
    expect(JSON.stringify(setup.savedPreferences)).toBe(savedPreferences);
    expect(setup.savePreferences).not.toHaveBeenCalled();
    expect(setup.install).not.toHaveBeenCalled();
    expect(onReady).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(setup.client.setupProvider).toHaveBeenCalledTimes(checkCount);
    expect(setup.refresh).toHaveBeenCalledTimes(refreshCount);
    await page.getByRole("button", { name: "Done", exact: true }).click();
    expect(onReady).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test.each(["dark", "light"] as const)(
  "named Connections account offers managed installation in the real %s sheet",
  async (scheme) => {
    const { page } = await import("vitest/browser");
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    appearance.scheme = scheme;
    appearance.scale = 1;
    await page.viewport(960, 720);
    setup.entries = [
      {
        provider: "opaque-account",
        label: "Tedt",
        cliAccountSource: "codex",
        status: "disabled",
        models: [],
      },
    ];
    setup.client.setupProvider.mockReset().mockResolvedValue(missingState);
    setup.install.mockClear();
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRegistriesRoot(container);
    try {
      await act(async () =>
        root.render(
          <ProviderSetupSheet serverId="host" provider="opaque-account" onClose={noop} />,
        ),
      );
      const install = page.getByRole("button", { name: "Install and continue", exact: true });
      await expect.element(install).toBeVisible();
      await expect.element(page.getByText("Install Codex?", { exact: true })).toBeVisible();
      expect(setup.installationProvider).toBe("codex");
      expect(setup.client.setupProvider).toHaveBeenCalledWith("opaque-account", "check");
      expect(setup.install).not.toHaveBeenCalled();
      await page.screenshot({
        path: `../../../../output/connections-tool-install-20261018/account-${scheme}-960.png`,
      });
      await install.click();
      expect(setup.install).toHaveBeenCalledOnce();
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);
function failedInstallationState(install: () => Promise<void>, error: string) {
  return { ...installationState(install, false), error };
}
function installationHeader(onPress: () => void) {
  return { ...setupHeader, actions: <InstallationHelp onPress={onPress} /> };
}

test.each([
  { width: 320, scheme: "dark" as const, scale: 1.25 },
  { width: 390, scheme: "light" as const, scale: 1 },
  { width: 960, scheme: "dark" as const, scale: 1 },
  { width: 960, scheme: "light" as const, scale: 1.25 },
])("installation failure explains recovery at $width px in $scheme", async (layout) => {
  const { page } = await import("vitest/browser");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  appearance.scheme = layout.scheme;
  appearance.scale = layout.scale;
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(layout.width, 800);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const open = vi.fn(async (_url: string) => {}),
    install = vi.fn(done),
    close = vi.fn();
  const theme = layout.scheme === "dark" ? darkTheme : lightTheme;
  const message =
    "The host could not verify the download server's certificate. Check its date, time and trusted certificates, or ask your network administrator.";
  const failedInstallation = failedInstallationState(install, message);
  const background = panelBackground(theme);
  const header = installationHeader(() => void open(failedState.installUrl));
  const content = (
    <ProviderSetupContent
      state={failedState}
      providerName="OpenCode"
      installation={failedInstallation}
      busy={false}
      error=""
      models="idle"
      loadedModels={[]}
      restart={false}
      client
      check={done}
      restartHost={done}
      setRestart={noop}
      onClose={close}
      openExternalUrl={open}
      setError={noop}
    />
  );
  try {
    await act(async () =>
      root.render(
        layout.width < 720 ? (
          <View style={background}>
            <SheetHeaderView header={header} onClose={close} />
            {content}
          </View>
        ) : (
          <AdaptiveModalSheet
            visible
            onClose={close}
            header={header}
            desktopMaxWidth={520}
            snapPoints={["75%"]}
            scrollable={false}
            desktopHeight="auto"
          >
            {content}
          </AdaptiveModalSheet>
        ),
      ),
    );
    await expect.element(page.getByRole("alert")).toHaveTextContent(message);
    expect(page.getByRole("alert").element().textContent).not.toContain("PROVIDER_INSTALL_");
    const alert = page.getByRole("alert").element() as HTMLElement;
    expect(alert.scrollWidth).toBeLessThanOrEqual(alert.clientWidth + 1);
    expect(document.body.scrollWidth).toBeLessThanOrEqual(layout.width);
    for (const label of ["Check again"]) {
      const control = page.getByRole("button", { name: label, exact: true });
      await expect.element(control).toBeVisible();
      expect(control.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(800);
    }
    expect(document.body.textContent).not.toContain("Install and continue");
    expect(document.body.textContent).not.toContain("Not now");
    expect(document.body.textContent).not.toContain("Open installation instructions");
    const help = page.getByRole("button", { name: "Installation instructions", exact: true });
    const closeIcon = page.getByRole("button", { name: "common.actions.close", exact: true });
    expect(help.element().querySelector('[data-icon="CircleQuestionMark"]')).not.toBeNull();
    expect(closeIcon.element().querySelector('[data-icon="X"]')).not.toBeNull();
    expect(help.element().getBoundingClientRect().right).toBeLessThanOrEqual(
      closeIcon.element().getBoundingClientRect().left,
    );
    expect(install).not.toHaveBeenCalled();
    await act(async () => help.click());
    expect(open).toHaveBeenCalledWith("https://example.test/official-setup");
    expect(install).not.toHaveBeenCalled();
    await page.screenshot({
      path: `../../../../../../../output/provider-install-errors-20261017/recovery-header-${layout.width}-${layout.scheme}.png`,
    });
    if (layout.width >= 720) {
      await page.getByRole("alert").hover();
      await help.hover();
      await expect.element(page.getByRole("tooltip")).toBeVisible();
      await expect
        .element(page.getByRole("tooltip"))
        .toHaveTextContent("Installation instructions");
    }
    await act(async () => closeIcon.click());
    expect(close).toHaveBeenCalledOnce();
  } finally {
    act(() => root.unmount());
    container.remove();
    appearance.scheme = "dark";
    appearance.scale = 1;
    vi.unstubAllGlobals();
  }
});

test("setup content and controls fit a phone-width surface", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  container.style.width = "350px";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        <ProviderSetupContent
          state={connectedState}
          busy={false}
          error=""
          models="checked"
          loadedModels={[{ id: "model", label: "Test model" }]}
          restart={false}
          client
          check={done}
          restartHost={done}
          setRestart={noop}
          onClose={noop}
          openExternalUrl={done}
          setError={noop}
        />,
      ),
    );
    expect(container.textContent).toContain("1 model loaded");
    const bounds = container.getBoundingClientRect();
    const controls = [...container.querySelectorAll<HTMLElement>('[role="button"]')];
    expect(controls.length).toBeGreaterThan(0);
    for (const control of controls) {
      expect(control.getBoundingClientRect().right).toBeLessThanOrEqual(bounds.right + 1);
      expect(control.scrollWidth).toBeLessThanOrEqual(control.clientWidth + 1);
    }
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

function installationState(install: () => Promise<void>, installing: boolean) {
  return {
    canInstall: true,
    installing,
    activating: false,
    message: "Installing Claude Code…",
    error: "",
    retryAvailable: false,
    steps: null,
    consent: null,
    runtime: null,
    jobCode: null,
    respondToConsent: done,
    dismissError: noop,
    install,
    cancel: done,
  };
}

test.each([
  { width: 320, scheme: "dark" as const, scale: 1.25 },
  { width: 390, scheme: "light" as const, scale: 1 },
  { width: 960, scheme: "dark" as const, scale: 1 },
])("model recovery actions share a row at $width/$scheme/$scale", async (layout) => {
  const { page } = await import("vitest/browser");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  appearance.scheme = layout.scheme;
  appearance.scale = layout.scale;
  await page.viewport(layout.width, 700);
  const container = document.createElement("div");
  container.style.width = `${Math.min(layout.width, 520)}px`;
  container.style.background = (layout.scheme === "dark" ? darkTheme : lightTheme).colors.surface2;
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const check = vi.fn(done);
  const setRestart = vi.fn();
  const restartHost = vi.fn(done);
  try {
    await act(async () =>
      root.render(
        <>
          <SheetHeaderView header={setupHeader} onClose={noop} />
          <ProviderSetupContent
            state={modelState}
            providerName="OpenCode"
            busy={false}
            error=""
            models="checked"
            loadedModels={[]}
            restart={false}
            client
            check={check}
            restartHost={restartHost}
            setRestart={setRestart}
            onClose={noop}
            openExternalUrl={done}
            setError={noop}
          />
        </>,
      ),
    );
    const refresh = page.getByRole("button", { name: "Check again", exact: true });
    const restart = page.getByRole("button", { name: "Restart host to reload models" });
    await expect.element(refresh).toBeVisible();
    await expect.element(restart).toBeVisible();
    expect(container.textContent).not.toContain("Finish later");
    const refreshBounds = refresh.element().getBoundingClientRect();
    const restartBounds = restart.element().getBoundingClientRect();
    expect(Math.abs(refreshBounds.top - restartBounds.top)).toBeLessThan(1);
    expect(refreshBounds.right).toBeLessThan(restartBounds.left);
    for (const control of [refresh.element(), restart.element()]) {
      const bounds = control.getBoundingClientRect();
      expect(bounds.right).toBeLessThanOrEqual(container.getBoundingClientRect().right + 1);
      expect(control.scrollWidth).toBeLessThanOrEqual(control.clientWidth + 1);
      expect(control.scrollHeight).toBeLessThanOrEqual(control.clientHeight + 1);
    }
    await page.screenshot({
      path: `../../../../../../../output/provider-setup-actions-20261017/recovery-${layout.width}-${layout.scheme}.png`,
      element: container,
    });
    await act(async () => refresh.click());
    expect(check).toHaveBeenCalledOnce();
    await act(async () => restart.click());
    expect(setRestart).toHaveBeenCalledWith(true);
    expect(restartHost).not.toHaveBeenCalled();
  } finally {
    act(() => root.unmount());
    container.remove();
    appearance.scheme = "dark";
    appearance.scale = 1;
    vi.unstubAllGlobals();
  }
});

test.each([320, 520])("guided install shows only the current step and fits %ipx", async (width) => {
  const { page } = await import("vitest/browser");
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 700);
  const container = document.createElement("div");
  container.style.width = `${width}px`;
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const install = vi.fn(async () => {});
  try {
    for (const step of ["consent", "progress", "ready"]) {
      const currentInstallation = installationState(install, step === "progress");
      await act(async () =>
        root.render(
          <ProviderSetupContent
            providerName="Claude Code"
            state={step === "ready" ? connectedState : missingState}
            installation={currentInstallation}
            busy={false}
            error=""
            models={step === "ready" ? "checked" : "idle"}
            loadedModels={step === "ready" ? [{ id: "model", label: "Test model" }] : []}
            restart={false}
            client
            check={done}
            restartHost={done}
            setRestart={noop}
            onClose={noop}
            openExternalUrl={done}
            setError={noop}
          />,
        ),
      );
      if (step === "consent") {
        expect(install).not.toHaveBeenCalled();
        expect(container.textContent).toContain("Install Claude Code?");
        expect(container.textContent).not.toContain("Checking your models");
        const installButton = page.getByRole("button", { name: "Install and continue" });
        expect(container.textContent).not.toContain("Not now");
        await act(async () => installButton.click());
        expect(install).toHaveBeenCalledTimes(1);
      }
      if (step === "progress") {
        expect(container.textContent).toContain("Cancel installation");
        expect(container.textContent).not.toContain("Install and continue");
      }
      expect(container.scrollWidth).toBeLessThanOrEqual(width);
      for (const button of container.querySelectorAll<HTMLElement>('[role="button"]')) {
        expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(
          container.getBoundingClientRect().right + 1,
        );
        expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth + 1);
      }
      await page.screenshot({
        path: `../../../../.vitest-screenshots/provider-install-${step}-${width}.png`,
        element: container,
      });
    }
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test.each([
  { width: 320, scheme: "dark" as const },
  { width: 960, scheme: "light" as const },
])("OpenCode consent names npm and fits $width/$scheme", async (layout) => {
  const { page } = await import("vitest/browser");
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  appearance.scheme = layout.scheme;
  appearance.scale = 1;
  await page.viewport(layout.width, 720);
  const container = document.createElement("div");
  container.style.width = `${Math.min(layout.width, 520)}px`;
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const install = vi.fn(async () => {});
  const onClose = vi.fn();
  try {
    const { darkTheme, lightTheme } = await import("@/styles/theme");
    container.style.background = (
      layout.scheme === "dark" ? darkTheme : lightTheme
    ).colors.surface0;
    await act(async () =>
      root.render(
        <ProviderSetupContent
          provider="opencode"
          providerName="OpenCode"
          state={missingState}
          installation={installationState(install, false)}
          busy={false}
          error=""
          models="idle"
          loadedModels={[]}
          restart={false}
          client
          check={done}
          restartHost={done}
          setRestart={noop}
          onClose={onClose}
          openExternalUrl={done}
          setError={noop}
        />,
      ),
    );
    expect(container.textContent).toContain("Install npm and OpenCode?");
    expect(container.textContent).toContain("Node.js (including npm)");
    expect(container.textContent).toContain(
      "New Amble terminals can use them; your existing Node.js and npm keep priority.",
    );
    await expect.element(page.getByTestId("opencode-data-notice")).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "About OpenCode", exact: true }))
      .toBeVisible();
    const aboutBounds = page
      .getByRole("button", { name: "About OpenCode", exact: true })
      .element()
      .getBoundingClientRect();
    const policyBounds = page
      .getByRole("link", { name: "Data Policies", exact: true })
      .element()
      .getBoundingClientRect();
    expect(aboutBounds.right).toBeLessThanOrEqual(policyBounds.left);
    expect(
      Math.abs(
        (aboutBounds.top + aboutBounds.bottom) / 2 - (policyBounds.top + policyBounds.bottom) / 2,
      ),
    ).toBeLessThanOrEqual(1);
    if (layout.width >= 720) {
      await page.getByRole("button", { name: "About OpenCode", exact: true }).click();
      await expect
        .element(
          page.getByText(
            "Amble is not affiliated with, sponsored by, or endorsed by OpenCode or Anomaly.",
          ),
        )
        .toBeVisible();
      expect(install).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
      await page.screenshot({
        path: "../../../../../../../output/provider-notices-20261019/opencode-about-desktop.png",
      });
      await page.getByRole("button", { name: /close/i }).click();
      await expect.poll(() => page.getByTestId("opencode-information").query()).toBeNull();
      await expect
        .element(page.getByRole("button", { name: "Install and continue" }))
        .toBeVisible();
    }
    expect(install).not.toHaveBeenCalled();
    const bounds = container.getBoundingClientRect();
    expect(container.scrollWidth).toBeLessThanOrEqual(bounds.width + 1);
    for (const control of container.querySelectorAll<HTMLElement>('[role="button"]')) {
      expect(control.getBoundingClientRect().right).toBeLessThanOrEqual(bounds.right + 1);
      expect(control.scrollWidth).toBeLessThanOrEqual(control.clientWidth + 1);
    }
    await page.screenshot({
      path: `../../../../../../../output/provider-notices-20261019/opencode-setup-${layout.width}-${layout.scheme}.png`,
      element: container,
    });
    expect(container.textContent).not.toContain("Not now");
    expect(onClose).not.toHaveBeenCalled();
    expect(install).not.toHaveBeenCalled();
    await act(async () => page.getByRole("button", { name: "Install and continue" }).click());
    expect(install).toHaveBeenCalledOnce();
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

const deviceState: ProviderSetupState = {
  ...connectedState,
  auth: "required",
  login: "running",
  verificationUrl: "https://auth.openai.com/codex/device",
  userCode: "ABCD-1234",
  instructions: "Enter this code in the sign-in page.",
};
const authenticatedState = {
  ...connectedState,
  verificationUrl: "https://auth.openai.com/codex/device",
  userCode: "ABCD-1234",
};

test.each([
  { width: 320, height: 568, scheme: "dark" as const, scale: 1 },
  { width: 960, height: 680, scheme: "dark" as const, scale: 1 },
  { width: 960, height: 680, scheme: "light" as const, scale: 1 },
  { width: 390, height: 700, scheme: "light" as const, scale: 1.35 },
])("completed model list scrolls with Done visible at $width/$scheme/$scale", async (layout) => {
  const { page } = await import("vitest/browser");
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  appearance.scheme = layout.scheme;
  appearance.scale = layout.scale;
  await page.viewport(layout.width, layout.height);
  const container = document.createElement("div");
  container.style.width = `${layout.width}px`;
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const onClose = vi.fn();
  const models = Array.from({ length: 12 }, (_, index) => ({
    id: `model-${index}`,
    label:
      index === 0
        ? "A very long model name with extra context and a long-model-identifier-without-any-short-breaks"
        : `Loaded model ${index + 1}`,
  }));
  const content = (
    <ProviderSetupContent
      state={modelState}
      providerName="OpenCode"
      busy={false}
      error=""
      models="checked"
      loadedModels={models}
      restart={false}
      client
      check={done}
      restartHost={done}
      setRestart={noop}
      onClose={onClose}
      openExternalUrl={done}
      setError={noop}
    />
  );
  try {
    const { darkTheme, lightTheme } = await import("@/styles/theme");
    const theme = layout.scheme === "dark" ? darkTheme : lightTheme;
    const background = panelBackground(theme);
    await act(async () =>
      root.render(
        // Gorhom's native sheet is stubbed by the shared browser runner. At compact
        // widths exercise the shipped header/content; desktop uses the real modal.
        layout.width < 720 ? (
          <View style={background}>
            <SheetHeaderView header={setupHeader} onClose={onClose} />
            {content}
          </View>
        ) : (
          <AdaptiveModalSheet
            visible
            onClose={onClose}
            header={setupHeader}
            desktopMaxWidth={520}
            snapPoints={["75%"]}
            scrollable={false}
            desktopHeight="auto"
          >
            {content}
          </AdaptiveModalSheet>
        ),
      ),
    );
    const doneButton = page.getByRole("button", { name: "Done", exact: true });
    await expect.element(doneButton).toBeVisible();
    await expect.element(page.getByText("12 models loaded", { exact: true })).toBeVisible();
    const list = page.getByRole("list", { name: "Loaded models" }).element() as HTMLElement;
    expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
    expect(document.body.textContent).not.toContain("Provider setup instructions");
    expect(document.body.textContent).not.toContain("Sign-in status");
    const before = doneButton.element().getBoundingClientRect();
    expect(before.bottom).toBeLessThanOrEqual(layout.height);
    expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth + 1);
    expect(document.body.scrollWidth).toBeLessThanOrEqual(layout.width);
    list.scrollTop = list.scrollHeight;
    await expect.poll(() => list.scrollTop).toBeGreaterThan(0);
    const last = page
      .getByText("Loaded model 12", { exact: true })
      .element()
      .getBoundingClientRect();
    expect(last.bottom).toBeLessThanOrEqual(list.getBoundingClientRect().bottom + 1);
    expect(doneButton.element().getBoundingClientRect().top).toBeCloseTo(before.top, 0);
    list.scrollTop = 0;
    await page.screenshot({
      path: `../../../../../../../output/provider-setup-model-list-20261017/ready-${layout.width}-${layout.scheme}.png`,
    });
    await act(async () => doneButton.click());
    expect(onClose).toHaveBeenCalledTimes(1);
  } finally {
    act(() => root.unmount());
    container.remove();
    appearance.scale = 1;
    vi.unstubAllGlobals();
  }
});

test.each([320, 960])(
  "device sign-in challenge fits %ipx and disappears after authentication",
  async (width) => {
    const { page } = await import("vitest/browser");
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 800);
    const container = document.createElement("div");
    container.style.width = `${width}px`;
    document.body.append(container);
    const root = createRegistriesRoot(container);
    const open = vi.fn(async () => {});
    const props = {
      busy: false,
      error: "",
      models: "idle" as const,
      loadedModels: [],
      restart: false,
      client: true,
      check: done,
      restartHost: done,
      setRestart: noop,
      onClose: noop,
      openExternalUrl: open,
      setError: noop,
    };
    try {
      await act(async () => root.render(<ProviderSetupContent {...props} state={deviceState} />));
      await expect.element(page.getByText("ABCD-1234", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Open sign-in page" }).click();
      expect(open).toHaveBeenCalledWith("https://auth.openai.com/codex/device");
      expect(document.body.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `../../../.vitest-screenshots/omp-device-sign-in-${width}.png`,
      });
      await act(async () =>
        root.render(<ProviderSetupContent {...props} state={authenticatedState} />),
      );
      expect(container.textContent).not.toContain("ABCD-1234");
      expect(container.textContent).not.toContain("Open sign-in page");
    } finally {
      act(() => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test.each([320, 960])(
  "saved account sign-in offers the supported methods at %ipx",
  async (width) => {
    const { page } = await import("vitest/browser");
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 720);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRegistriesRoot(container);
    const check = vi.fn(async () => {});
    const dismiss = () => {};
    const state: ProviderSetupState = {
      installed: true,
      auth: "required",
      login: "idle",
      canLogin: true,
      canLoginWithCode: true,
      instructions: "Choose how to sign in to this Claude account.",
    };
    const render = (remoteSignIn: boolean, canLoginWithCode = true) => (
      <AdaptiveModalSheet visible header={{ title: "Sign in to Claude" }} onClose={dismiss}>
        <ProviderSetupContent
          state={{ ...state, canLoginWithCode }}
          chooseSignInMethod
          remoteSignIn={remoteSignIn}
          busy={false}
          error=""
          models="idle"
          loadedModels={[]}
          restart={false}
          client
          check={check}
          restartHost={done}
          setRestart={noop}
          onClose={noop}
          openExternalUrl={done}
          setError={noop}
        />
      </AdaptiveModalSheet>
    );
    try {
      await act(async () => root.render(render(false)));
      const browser = page.getByRole("button", { name: "Sign in with the browser" });
      const code = page.getByRole("button", { name: "Sign in with a code" });
      await expect.element(browser).toBeVisible();
      await expect.element(code).toBeVisible();
      await browser.click();
      expect(check).toHaveBeenLastCalledWith("login-browser");
      await page.screenshot({
        path: `../../../.vitest-screenshots/provider-sign-in-method-${width}.png`,
      });
      await act(async () => root.render(render(true)));
      await expect.element(browser).not.toBeInTheDocument();
      await code.click();
      expect(check).toHaveBeenLastCalledWith("login-code");
      await act(async () => root.render(render(true, false)));
      await expect.element(code).not.toBeInTheDocument();
      await expect
        .element(page.getByRole("button", { name: "Sign in with the browser" }))
        .toBeVisible();
    } finally {
      act(() => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);
