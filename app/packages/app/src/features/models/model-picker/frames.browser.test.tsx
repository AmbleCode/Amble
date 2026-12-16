import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { CombinedModelSelector } from "@/components/combined-model-selector";
import { CompactModelSheet } from "@/composer/agent-controls/model-sheet";
import { KeyboardActionDispatcherProvider } from "@/keyboard/keyboard-action-dispatcher-context";
import { buildSelectableProviderSelectorProviders } from "@/provider-selection/provider-selection";
import { darkTheme } from "@/styles/theme";
import { toolbarGlyphsFor } from "@/components/ui/control-geometry";

// Phone widths draw the real bottom sheet.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));

vi.mock("@/runtime/host-features", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/runtime/host-features")>();
  return { ...actual, useHostFeature: () => false };
});

vi.mock("react-native-unistyles", async () => {
  try {
    const { darkTheme: theme } = await import("@/styles/theme");
    return {
      StyleSheet: {
        create: (styles: unknown) => (typeof styles === "function" ? styles(theme) : styles),
        absoluteFill: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      },
      withUnistyles: (Component: React.ElementType) => (props: Record<string, unknown>) =>
        React.createElement(Component, {
          ...(typeof props.uniProps === "function" ? props.uniProps(theme) : {}),
          ...props,
        }),
      useUnistyles: () => ({ theme, rt: { breakpoint: window.innerWidth < 720 ? "sm" : "lg" } }),
      UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    };
  } catch (error) {
    console.error("[mock-factory react-native-unistyles]", (error as Error)?.stack ?? error);
    throw error;
  }
});

vi.mock("react-i18next", async (importOriginal) => {
  try {
    const actual = await importOriginal<typeof import("react-i18next")>();
    const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
    const labels: Record<string, string> = {
      ...Object.fromEntries(
        Object.entries(en.modelSelector).map(([key, value]) => [`modelSelector.${key}`, value]),
      ),
      "modelSelector.automaticKeySwitching": "Automatic key switching",
      "modelSelector.keyCountPlural": "{{count}} keys",
      "modelSelector.models": "Models",
      "modelSelector.model": "Model",
      "agentControls.sheet.title": "Agent settings",
    };
    return {
      ...actual,
      useTranslation: () => ({
        t: (key: string, options?: Record<string, string | number>) =>
          (labels[key] ?? key).replace(/{{(\w+)}}/g, (_match, name: string) =>
            String(options?.[name] ?? ""),
          ),
      }),
    };
  } catch (error) {
    console.error("[mock-factory react-i18next]", (error as Error)?.stack ?? error);
    throw error;
  }
});

vi.mock("@/components/provider-icons", () => {
  const ProviderIcon = () => null;
  return {
    getProviderIcon: () => ProviderIcon,
    useProviderIcon: () => ProviderIcon,
    useProviderIcons: () => () => ProviderIcon,
    SvgIcon: ProviderIcon,
  };
});

vi.mock("@/runtime/host-runtime", () => {
  const store = new Proxy({}, { get: () => () => null });
  return {
    useHostRuntimeClient: () => null,
    useHostRuntimeIsConnected: () => false,
    useHostRuntimeSnapshot: () => null,
    useHosts: () => [],
    getHostRuntimeStore: () => store,
    isHostRuntimeConnected: () => false,
    isHostRuntimeDirectoryLoading: () => false,
    useHostMutations: () => ({}),
    useHostRegistryLoaded: () => true,
    useHostRuntimeAgentDirectoryStatus: () => "ready",
    useHostRuntimeConnectionStatus: () => "online",
    useHostRuntimeConnectionStatuses: () => new Map(),
    useHostRuntimeLastError: () => null,
  };
});

vi.mock("@/agent-profiles", () => ({
  AgentProfileGlyph: () => null,
  useAgentProfiles: () => ({ profiles: null }),
  useAgentProfilePicker: () => null,
  useAgentProfileEditor: () => ({ element: null }),
  saveAgentProfileDraftIntent: vi.fn(),
  saveAgentModelDraftIntent: vi.fn(),
}));

vi.mock("@/features/connections/direct-provider-connections", async (importOriginal) => {
  try {
    return {
      ...(await importOriginal<
        typeof import("@/features/connections/direct-provider-connections")
      >()),
      ...(await import("@/features/connections/direct-provider-connections/model-browser-groups")),
      // Pure source helpers the model entries read from the barrel.
      ...(await import("@/features/connections/direct-provider-connections/automatic/models")),
      ...(await import("@/features/connections/direct-provider-connections/key-sources")),
      ...(await import("@/features/connections/direct-provider-connections/automatic/use-model-select")),
      useCreateProviderConnection: () => undefined,
    };
  } catch (error) {
    console.error(
      "[mock-factory @/features/connections/direct-provider-connections]",
      (error as Error)?.stack ?? error,
    );
    throw error;
  }
});

vi.mock("@/contexts/toast-context", () => ({
  useToast: () => ({ show: vi.fn(), error: vi.fn(), copied: vi.fn() }),
  useOptionalToast: () => null,
  ToastApiProvider: ({ children }: { children?: React.ReactNode }) => children,
}));

vi.mock("expo-router", () => ({
  router: { back: vi.fn(), canGoBack: () => false, navigate: vi.fn(), push: vi.fn() },
  useLocalSearchParams: () => ({}),
  usePathname: () => "/",
  useFocusEffect: () => undefined,
  useNavigation: () => ({}),
  Redirect: () => null,
  useRouter: () => ({ back: vi.fn(), navigate: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));

const model = (provider: string, id: string, label: string) => ({ provider, id, label });
const savedKey = (provider: string, label: string): ProviderSnapshotEntry => ({
  provider,
  label,
  enabled: true,
  status: "ready",
  directKeySource: "codex",
  models: [model(provider, "model", "Model")],
});
const entries: ProviderSnapshotEntry[] = [
  {
    provider: "claude",
    label: "Claude",
    enabled: true,
    status: "ready",
    models: [model("claude", "opus", "Opus")],
  },
  savedKey("codex-one", "Codex one"),
  savedKey("codex-two", "Work"),
];
const providers = buildSelectableProviderSelectorProviders(entries, { selectedProvider: null });
const GROUP = "model-provider-direct-key-source:codex";
const AUTOMATIC_ROW = "model-row-automatic-key-source:codex-model";

interface HarnessProps {
  selectedProvider?: string;
  initialAutomatic?: boolean;
  onSelect: (provider: string, modelId: string) => void;
  onAutomatic: (enabled: boolean) => void;
  sheet?: boolean;
}

function Harness({
  selectedProvider = "claude",
  initialAutomatic = false,
  onSelect,
  onAutomatic,
  sheet = false,
}: HarnessProps) {
  const [automatic, setAutomatic] = React.useState(initialAutomatic);
  const changeAutomatic = React.useCallback(
    (enabled: boolean) => {
      setAutomatic(enabled);
      onAutomatic(enabled);
    },
    [onAutomatic],
  );
  const selectedModel = selectedProvider === "claude" ? "opus" : "model";
  if (sheet) {
    return (
      <CompactModelSheet
        providers={providers}
        selectedProvider={selectedProvider}
        selectedModel={selectedModel}
        thinkingLabel={null}
        effortKeys={null}
        onSelect={onSelect}
        isLoading={false}
        autoKeyFailover={automatic}
        onAutoKeyFailoverChange={changeAutomatic}
        glyphs={TOUCH_GLYPHS}
        showLabels
        canSwitchProvider
        controls={EMPTY_CONTROLS}
        pluginItems={null}
        openControlId={null}
        onOpenControlIdChange={noop}
      />
    );
  }
  return (
    <CombinedModelSelector
      providers={providers}
      selectedProvider={selectedProvider}
      selectedModel={selectedModel}
      isLoading={false}
      autoKeyFailover={automatic}
      onAutoKeyFailoverChange={changeAutomatic}
      onSelect={onSelect}
    />
  );
}

const FRAME_STYLE = { flex: 1 };
const TOUCH_GLYPHS = toolbarGlyphsFor("touch");
const EMPTY_CONTROLS = { thinkingItems: [], featureItems: [], modeControl: null };
function noop() {}

const found = (testId: string) => document.querySelector(`[data-testid="${testId}"]`);
const press = async (testId: string) => {
  await expect.poll(() => found(testId), { message: testId }).not.toBeNull();
  await act(async () => {
    found(testId)!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function mount(width: number, props: HarnessProps) {
  await page.viewport(width, 760);
  container = document.createElement("div");
  // Sheets size themselves to this box, so it needs the height of the screen.
  container.style.cssText = `display:flex;flex-direction:column;height:720px;width:${width - 40}px;padding:20px;background:${darkTheme.colors.surface0}`;
  document.body.style.backgroundColor = darkTheme.colors.surface0;
  document.body.appendChild(container);
  root = createRoot(container);
  const client = new QueryClient();
  await act(async () =>
    root.render(
      <GestureHandlerRootView style={FRAME_STYLE}>
        <BottomSheetModalProvider>
          <QueryClientProvider client={client}>
            <KeyboardActionDispatcherProvider>
              <Harness {...props} />
            </KeyboardActionDispatcherProvider>
          </QueryClientProvider>
        </BottomSheetModalProvider>
      </GestureHandlerRootView>,
    ),
  );
  await press("combined-model-selector");
}

describe("desktop picker with grouped connections", () => {
  it("opens a group beside the rail and steps through switching and back", async () => {
    const onSelect = vi.fn();
    const onAutomatic = vi.fn();
    await mount(1000, { onSelect, onAutomatic });
    await expect.poll(() => found(GROUP)?.textContent).toContain("2 keys");
    expect(found("model-picker-connect-ai")).toBeNull();
    expect(found("model-row-claude-opus")).not.toBeNull();
    await press(GROUP);
    await expect.poll(() => found("model-key-auto-failover")).not.toBeNull();
    expect(found("model-picker-rail")).not.toBeNull();
    expect(found("model-provider-codex-two")).not.toBeNull();
    await page.screenshot({ path: ".vitest-screenshots/picker-desktop-group.png" });
    await press("model-key-auto-failover");
    await expect.poll(() => found(AUTOMATIC_ROW)).not.toBeNull();
    expect(found("model-picker-rail")).not.toBeNull();
    await page.screenshot({ path: ".vitest-screenshots/picker-desktop-automatic.png" });
    await press(AUTOMATIC_ROW);
    await expect.poll(() => onSelect.mock.calls).toEqual([["codex-one", "model"]]);
    expect(onAutomatic).toHaveBeenCalledWith(true);
    await expect.poll(() => found("model-picker")).toBeNull();
  });

  it("opens on the automatic page while switching and Backspace steps up", async () => {
    await mount(1000, {
      selectedProvider: "codex-two",
      initialAutomatic: true,
      onSelect: vi.fn(),
      onAutomatic: vi.fn(),
    });
    await expect.poll(() => found(AUTOMATIC_ROW)).not.toBeNull();
    await expect
      .poll(() => document.activeElement?.getAttribute("data-testid"))
      .toBe("model-search-input");
    await act(async () => userEvent.keyboard("{Backspace}"));
    await expect.poll(() => found("model-key-auto-failover")).not.toBeNull();
    expect(found(AUTOMATIC_ROW)).toBeNull();
  });

  it("searches every provider from a group and lists its matching connections", async () => {
    const onSelect = vi.fn();
    const onAutomatic = vi.fn();
    await mount(1000, { onSelect, onAutomatic });
    await press(GROUP);
    await expect.poll(() => found("model-key-auto-failover")).not.toBeNull();
    await act(async () => userEvent.keyboard("work"));
    await expect.poll(() => found("model-connection-match-codex-two")).not.toBeNull();
    expect(found("model-connection-match-codex-one")).toBeNull();
    await page.screenshot({ path: ".vitest-screenshots/picker-desktop-connection-search.png" });
    await press("model-connection-match-codex-two");
    await press("model-row-codex-two-model");
    await expect.poll(() => onSelect.mock.calls).toEqual([["codex-two", "model"]]);
    expect(onAutomatic).not.toHaveBeenCalled();
  });

  it("resolves an automatic search result from a plain provider's pane", async () => {
    const onSelect = vi.fn();
    const onAutomatic = vi.fn();
    await mount(1000, { onSelect, onAutomatic });
    await expect.poll(() => found("model-row-claude-opus")).not.toBeNull();
    await act(async () => userEvent.keyboard("model"));
    await press(AUTOMATIC_ROW);
    await expect.poll(() => onSelect.mock.calls).toEqual([["codex-one", "model"]]);
    expect(onAutomatic).toHaveBeenCalledWith(true);
  });
});

describe.each([{ sheet: false }, { sheet: true }])(
  "phone picker with grouped connections (agent settings: $sheet)",
  ({ sheet }) => {
    it("opens a group as a page, returns to the list and selects through switching", async () => {
      const onSelect = vi.fn();
      const onAutomatic = vi.fn();
      await mount(390, { onSelect, onAutomatic, sheet });
      // A settings row takes its press on an overlay, so this one needs a real click.
      if (sheet) await page.getByTestId("agent-controls-model").click();
      await expect.poll(() => found(GROUP)?.textContent).toContain("2 keys");
      expect(found("model-picker-connect-ai")).toBeNull();
      await page.screenshot({ path: `.vitest-screenshots/picker-phone-list-${sheet}.png` });
      await press(GROUP);
      await expect.poll(() => found("model-key-auto-failover")).not.toBeNull();
      expect(found("model-search-all-input")).toBeNull();
      await page.screenshot({ path: `.vitest-screenshots/picker-phone-group-${sheet}.png` });
      await press("sheet-header-back");
      await expect.poll(() => found("model-search-all-input")).not.toBeNull();
      await press(GROUP);
      await press("model-key-auto-failover");
      await press(AUTOMATIC_ROW);
      await expect.poll(() => onSelect.mock.calls).toEqual([["codex-one", "model"]]);
      expect(onAutomatic).toHaveBeenCalledWith(true);
    });
  },
);
