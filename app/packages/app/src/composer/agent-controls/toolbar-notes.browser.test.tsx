import React, { act, useMemo, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { PortalProvider } from "@gorhom/portal";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { LYRE_ROUTING_PROVIDER_ID } from "@getpaseo/protocol/amble-routing";
import { CommandCenterProvider } from "@/command-center/provider";
import { DraftAgentControls } from "@/composer/agent-controls";
import { MessageInput } from "@/composer/input/input";
import type { ToastApi } from "@/components/toast-host";
import { ToastApiProvider } from "@/contexts/toast-api-context";
import type { RoutingHealthStatus } from "@/features/routing/amble-routing";
import { KeyboardActionDispatcherProvider } from "@/keyboard/keyboard-action-dispatcher-context";
import { buildSelectableProviderSelectorProviders } from "@/provider-selection/provider-selection";
import { darkTheme } from "@/styles/theme";

const routing = vi.hoisted(() => ({
  status: { kind: "running", entryId: "a" } as unknown,
  entryName: null as string | null,
}));

// The selector reads "Priority" in every state, so only the note differs between them.
vi.mock("@/features/routing/amble-routing/use-routing-health", () => ({
  useRoutingHealth: () => ({
    status: routing.status as RoutingHealthStatus,
    entryName: routing.entryName,
    providerId: null,
    modelId: routing.entryName === null ? "Priority" : null,
    keyLabel: null,
    entries: null,
    usage: [],
  }),
}));

// Phone widths draw the real bottom sheet.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));

vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/host-features")>()),
  useHostFeature: (_serverId: string, feature: string) => feature === "ambleRouting",
}));

vi.mock("react-native-unistyles", async () => {
  try {
    const { darkTheme: theme } = await import("@/styles/theme");
    const breakpoint = () => (window.innerWidth < 720 ? "sm" : "lg");
    return {
      StyleSheet: {
        create: (styles: unknown) => (typeof styles === "function" ? styles(theme) : styles),
        absoluteFill: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
        absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
        hairlineWidth: 1,
      },
      withUnistyles: (Component: React.ElementType) =>
        React.forwardRef((props: Record<string, unknown>, ref) =>
          React.createElement(Component, {
            ...(typeof props.uniProps === "function" ? props.uniProps(theme) : {}),
            ...props,
            ref,
          }),
        ),
      useUnistyles: () => ({ theme, rt: { breakpoint: breakpoint() } }),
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
    const { ambleRoutingResources } = await import("@/i18n/resources/amble-routing");
    const resources = { ...en, ambleRouting: ambleRoutingResources.en } as Record<string, unknown>;
    const t = (key: string, options?: Record<string, string | number>) => {
      const text = key
        .split(".")
        .reduce<unknown>(
          (node, part) => (node as Record<string, unknown> | undefined)?.[part],
          resources,
        );
      return (typeof text === "string" ? text : key).replace(/{{(\w+)}}/g, (_match, name: string) =>
        String(options?.[name] ?? ""),
      );
    };
    return { ...actual, useTranslation: () => ({ t, i18n: { language: "en" } }) };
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

const providers = buildSelectableProviderSelectorProviders(
  [
    {
      provider: LYRE_ROUTING_PROVIDER_ID,
      label: "Amble Routing",
      enabled: true,
      status: "ready",
      models: [{ provider: LYRE_ROUTING_PROVIDER_ID, id: "priority", label: "Priority" }],
    },
    {
      provider: "claude",
      label: "Claude",
      enabled: true,
      status: "ready",
      models: [{ provider: "claude", id: "opus", label: "Opus" }],
    },
  ],
  { selectedProvider: null },
);
const THINKING = [
  { id: "medium", label: "Medium" },
  { id: "high", label: "High" },
];
const MODES = [
  { id: "bypass", label: "Bypass" },
  { id: "default", label: "Default" },
];
const noop = () => undefined;
const TOAST = { show: noop, error: noop, copied: noop } as unknown as ToastApi;
const accept = () => true;
const EMPTY = {};
const ATTACHMENTS: never[] = [];
const REPLACEMENT = { kind: "initial" as const, key: "draft", text: "" };

function Composer({ width }: { width: number }) {
  const controls = useMemo(
    () => (
      <DraftAgentControls
        draftId="draft"
        serverId="server"
        providerDefinitions={[]}
        selectedProvider={LYRE_ROUTING_PROVIDER_ID}
        modeOptions={MODES}
        selectedMode="bypass"
        onSelectMode={noop}
        models={[]}
        selectedModel="priority"
        effectiveModelId="priority"
        onSelectModel={noop}
        isModelLoading={false}
        modelSelectorProviders={providers}
        isAllModelsLoading={false}
        onSelectProviderAndModel={accept}
        thinkingOptions={THINKING}
        selectedThinkingOptionId="medium"
        onSelectThinkingOption={noop}
        onApplyAgentProfile={noop}
        options={EMPTY}
        onSetOption={noop}
        modelSelectorServerId="server"
        metadata={EMPTY}
        onSetMetadata={noop}
        showToolbar
      />
    ),
    [],
  );
  return (
    <div
      style={{ width, boxSizing: "border-box", padding: 12, background: darkTheme.colors.surface0 }}
    >
      <MessageInput
        value=""
        onChangeText={noop}
        onSubmit={noop}
        attachments={ATTACHMENTS}
        cwd="/"
        attachmentMenuItems={ATTACHMENTS}
        client={null}
        leftContent={controls}
        defaultSendBehavior="interrupt"
        sendShortcut="enter"
        textReplacement={REPLACEMENT}
        placeholder="Message"
      />
    </div>
  );
}

function AppProviders({ children }: { children: ReactNode }) {
  return (
    <KeyboardActionDispatcherProvider>
      <CommandCenterProvider>
        <ToastApiProvider api={TOAST}>{children}</ToastApiProvider>
      </CommandCenterProvider>
    </KeyboardActionDispatcherProvider>
  );
}

function Providers({ children }: { children: ReactNode }) {
  const client = useMemo(() => new QueryClient(), []);
  return (
    <QueryClientProvider client={client}>
      <GestureHandlerRootView>
        <BottomSheetModalProvider>
          <PortalProvider>
            <AppProviders>{children}</AppProviders>
          </PortalProvider>
        </BottomSheetModalProvider>
      </GestureHandlerRootView>
    </QueryClientProvider>
  );
}

let root: Root | null = null;
let container: HTMLDivElement | null = null;

async function render(width: number) {
  await page.viewport(Math.max(width, 390), 320);
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  await act(async () =>
    root!.render(
      <Providers>
        <Composer width={width} />
      </Providers>,
    ),
  );
  // The toolbar picks its density from its measured width.
  await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
}

function unmount() {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
}

const box = (element: Element) => element.getBoundingClientRect();

/** Every control in the toolbar row, as the widths the row gave them. */
function controlWidths() {
  const toolbar = document.querySelector('[data-testid="agent-controls-toolbar"]')!;
  return Array.from(toolbar.querySelectorAll('[role="button"], button')).map((control) =>
    Math.round(box(control).width),
  );
}

const note = () => document.querySelector('[data-testid="amble-routing-health"]');

function moveRoute(entryName: string) {
  routing.status = { kind: "failing_over", entryId: "a", reason: "usage" };
  routing.entryName = entryName;
}

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  routing.status = { kind: "running", entryId: "a" };
  routing.entryName = null;
});
afterEach(unmount);

describe("composer routing note", () => {
  for (const width of [1280, 780]) {
    it(`leaves the controls' widths alone at ${width}px`, async () => {
      await render(width);
      const quiet = controlWidths();
      expect(note()).toBeNull();
      unmount();

      moveRoute("claude-sonnet-5-5 through the second saved key of this computer");
      await render(width);
      expect(controlWidths()).toEqual(quiet);

      const toolbar = document.querySelector('[data-testid="agent-controls-toolbar"]')!;
      expect(box(note()!).top).toBeGreaterThanOrEqual(box(toolbar).bottom);
      expect(toolbar.contains(note())).toBe(false);
    });
  }

  it("adds nothing to the folded phone toolbar", async () => {
    moveRoute("claude-sonnet-5-5");
    await render(390);
    expect(note()).toBeNull();
  });
});
