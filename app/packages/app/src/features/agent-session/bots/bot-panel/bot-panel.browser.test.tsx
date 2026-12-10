/* eslint-disable react-perf/jsx-no-new-object-as-prop, react-perf/jsx-no-new-function-as-prop -- Synthetic fixtures swap props to prove disclosure state survives data changes. */
import React, { act, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { SafeAreaFrameContext, SafeAreaInsetsContext } from "react-native-safe-area-context";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { expect, test, vi, type Mock } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { KeyboardActionDispatcherProvider } from "@/keyboard/keyboard-action-dispatcher-context";
import { i18n } from "@/i18n/i18next";
import { BotPanel } from "./index";
import type {
  BotPanelActivityKind,
  BotPanelProps,
  BotPanelSettingsGroup,
  BotPanelTarget,
} from "./model";

const appearance = vi.hoisted(() => ({ mode: "light" }));
const OUT = "../../../../../../../../output/chords-bot-panel-20261106";
const NOW = 1_793_000_000_000;
const MIN = 60_000;
const DAY = 24 * 60 * MIN;

// The shared native-only alias renders no modal; the narrow picker is a sheet, so use the web one.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("lucide-react-native", async () => await import("lucide-react"));
vi.mock("react-native-svg", async (importOriginal) => {
  // The composer picker draws provider glyphs, which need more of the SVG set than the panel does.
  const original = await importOriginal<Record<string, unknown>>();
  const react = await import("react");
  const entries = ["Svg", "Path", "Circle", "G", "Line", "Rect", "Polyline", "Polygon"].map(
    (name) => {
      const tag = name.toLowerCase();
      const Component = ({
        children,
        testID,
        ...props
      }: React.SVGProps<SVGSVGElement> & { testID?: string }) =>
        react.createElement(tag, { ...props, "data-testid": testID }, children);
      return [name, Component];
    },
  );
  const components = Object.fromEntries(entries);
  return { ...original, ...components, default: components.Svg };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const { StyleSheet: nativeStyles } = await import("react-native");
  const current = () => (appearance.mode === "dark" ? darkTheme : lightTheme);
  type Palette = ReturnType<typeof current>;
  const responsive = (value: unknown): unknown => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    const record = value as Record<string, unknown>;
    if ("xs" in record && "md" in record) return window.innerWidth < 720 ? record.xs : record.md;
    return Object.fromEntries(
      Object.entries(record).map(([key, entry]) => [key, responsive(entry)]),
    );
  };
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: window.innerWidth < 720 ? "xs" : "md" },
    }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      ...nativeStyles,
      create: (styles: Record<string, unknown> | ((theme: Palette) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              responsive(typeof styles === "function" ? styles(current())[key] : styles[key]),
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: Palette, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: Palette, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current(), { breakpoint: "md" }),
          ...uniProps?.(current(), { breakpoint: "md" }),
        });
      },
  };
});

/** The narrow sheet opens on the provider list; the wide popover opens on the models. */
async function openOnModels(providerRow: string, modelRow: string) {
  await page.getByTestId("combined-model-selector").click();
  // The provider list searches everything and names its field apart from a provider's own.
  await expect.element(page.getByTestId(/^model-search(-all)?-input$/)).toBeVisible();
  const row = page.getByTestId(modelRow);
  if (row.elements().length === 0) {
    await page.getByTestId(providerRow).click();
  }
  await expect.element(row).toBeVisible();
}

// ---------------------------------------------------------------------------------------------
// Fixtures

const providers: BotPanelProps["providers"] = [
  {
    id: "claude",
    label: "Claude Code",
    available: true,
    keys: [
      {
        id: "claude-primary",
        label: "Primary key",
        kind: "api-key",
        detail: "sk-...4f2a",
        available: true,
        models: [
          { id: "opus", label: "Opus 4.7" },
          { id: "sonnet", label: "Sonnet 4.6" },
          { id: "haiku", label: "Haiku 4.5" },
        ],
      },
      {
        id: "claude-account",
        label: "Work sign-in",
        kind: "account",
        detail: "Signed in as Jon",
        available: true,
        models: [
          { id: "opus", label: "Opus 4.7" },
          { id: "sonnet", label: "Sonnet 4.6" },
        ],
      },
      {
        id: "claude-spare",
        label: "Spare key",
        kind: "api-key",
        detail: "sk-...91c0",
        available: false,
        unavailableReason: "This key was rejected. Check it in Connections.",
        models: [{ id: "sonnet", label: "Sonnet 4.6" }],
      },
    ],
  },
  {
    id: "codex",
    label: "Codex",
    available: true,
    keys: [
      {
        id: "codex-team",
        label: "Team Codex plan",
        kind: "account",
        detail: "Signed in as Jon",
        available: true,
        models: [
          { id: "gpt-codex", label: "GPT-5.5 Codex" },
          { id: "gpt-mini", label: "GPT-5.5 Mini" },
        ],
      },
    ],
  },
  {
    id: "gemini",
    label: "Gemini CLI",
    available: false,
    unavailableReason: "Sign in to Gemini on this computer to use it.",
    keys: [
      {
        id: "gemini-free",
        label: "Gemini free tier",
        kind: "built-in",
        available: false,
        models: [{ id: "pro", label: "Gemini 3 Pro" }],
      },
    ],
  },
];

/**
 * What the composer's provider list holds for these connections: one provider per connection,
 * each with its models, or the host's reason when it cannot be used.
 */
function pickerFor(list: BotPanelProps["providers"]): BotPanelProps["modelPicker"] {
  return {
    serverId: null,
    isLoading: false,
    providers: list.flatMap((provider) =>
      provider.keys.map((key) => {
        const label =
          provider.keys.length > 1 ? `${provider.label} \u00b7 ${key.label}` : provider.label;
        return {
          id: key.id,
          label,
          modelSelection:
            key.available && provider.available
              ? {
                  kind: "models" as const,
                  rows: key.models.map((model) => ({
                    favoriteKey: `${key.id}:${model.id}`,
                    provider: key.id,
                    providerLabel: label,
                    modelId: model.id,
                    modelLabel: model.label,
                  })),
                }
              : {
                  kind: "error" as const,
                  message: key.unavailableReason ?? provider.unavailableReason ?? "Unavailable",
                },
        };
      }),
    ),
  };
}

const claudeModel: BotPanelProps["model"] = {
  providerId: "claude",
  keyId: "claude-primary",
  modelId: "opus",
  providerLabel: "Claude Code",
  keyLabel: "Primary key",
  modelLabel: "Opus 4.7",
  status: "ready",
};

const codexModel: BotPanelProps["model"] = {
  providerId: "codex",
  keyId: "codex-team",
  modelId: "gpt-codex",
  providerLabel: "Codex",
  keyLabel: "Team Codex plan",
  modelLabel: "GPT-5.5 Codex",
  status: "working",
  statusLabel: "Working",
};

const routingBackups: BotPanelProps["backups"] = {
  mode: "routing",
  entries: [
    {
      id: "primary",
      label: "Primary key",
      providerLabel: "Claude Code",
      enabled: true,
      state: "failed",
      note: "Rate limit reached. Retry in 14 min.",
    },
    {
      id: "team",
      label: "Team Codex plan",
      providerLabel: "Codex",
      enabled: true,
      state: "active",
    },
    {
      id: "free",
      label: "Gemini free tier",
      providerLabel: "Gemini CLI",
      enabled: false,
      state: "standby",
    },
  ],
  failoverHappened: { from: "Primary key", to: "Team Codex plan", at: NOW - 12 * MIN },
};

const automaticBackups: BotPanelProps["backups"] = {
  mode: "automatic",
  canEnableRouting: true,
  entries: [
    {
      id: "k1",
      label: "Anthropic key 1",
      providerLabel: "Claude Code",
      enabled: true,
      state: "active",
    },
    {
      id: "k2",
      label: "Anthropic key 2",
      providerLabel: "Claude Code",
      enabled: true,
      state: "cooldown",
      note: "Rate limited. Available again in 3 min.",
    },
    {
      id: "k3",
      label: "Anthropic key 3",
      providerLabel: "Claude Code",
      enabled: true,
      state: "standby",
    },
  ],
};

const offBackups: BotPanelProps["backups"] = {
  mode: "off",
  canEnableRouting: true,
  entries: automaticBackups.entries.map((entry) => ({
    ...entry,
    state: "standby" as const,
    note: undefined,
  })),
};

const unavailableBackups: BotPanelProps["backups"] = {
  mode: "unavailable",
  reason: "This computer needs an update before it can offer backups for a chat.",
  entries: [],
};

const baseProps = (cb: Callbacks): BotPanelProps => ({
  bot: { id: "researcher", name: "Researcher", subtitle: "Launch research" },
  model: claudeModel,
  providers,
  modelPicker: pickerFor(providers),
  switchState: "idle",
  onContinueOn: cb.onContinueOn,
  onSelectModel: cb.onSelectModel,
  onConnectProvider: cb.onConnectProvider,
  onDeleteEarlierChat: cb.onDeleteEarlierChat,
  backups: routingBackups,
  onToggleBackupEntry: cb.onToggleBackupEntry,
  onMoveBackupEntry: cb.onMoveBackupEntry,
  onSetBackupMode: cb.onSetBackupMode,
  rows: [
    { id: "computer", group: "computer", label: "Computer", value: "Studio Mac" },
    { id: "source", group: "computer", label: "Source", value: "Research notes folder" },
    { id: "spaces", group: "spaces", label: "Linked Spaces", value: "Launch, Research, +1" },
  ],
  capabilities: [
    { id: "research", label: "Research", value: "Ask first" },
    { id: "memory", label: "Memory", value: "Remember and recall" },
    { id: "connections", label: "Connections", value: "Read only" },
    { id: "browser", label: "Browser", value: "Off" },
  ],
  activity: { running: 2, schedules: 3, responsibilities: 1, memories: 24 },
  onOpenSettings: cb.onOpenSettings,
  onOpenActivity: cb.onOpenActivity,
  onClearContext: cb.onClearContext,
  earlierChats: [
    { id: "e1", title: "Competitor pricing summary", updatedAt: NOW - 2 * DAY },
    { id: "e2", title: "Launch checklist review", updatedAt: NOW - 5 * 60 * MIN },
    { id: "e3", title: "Interview notes, round two", updatedAt: NOW - 20 * DAY },
  ],
  onOpenEarlierChat: cb.onOpenEarlierChat,
  now: NOW,
});

interface Callbacks {
  onContinueOn: Mock<(keyId: string, modelId: string) => void>;
  onSelectModel: Mock<(target: BotPanelTarget) => void>;
  onConnectProvider: Mock<() => void>;
  onDeleteEarlierChat: Mock<(id: string) => void>;
  onToggleBackupEntry: Mock<(id: string, enabled: boolean) => void>;
  onMoveBackupEntry: Mock<(id: string, direction: "up" | "down") => void>;
  onSetBackupMode: Mock<(mode: "routing") => void>;
  onOpenSettings: Mock<(group: BotPanelSettingsGroup) => void>;
  onOpenActivity: Mock<(kind: BotPanelActivityKind) => void>;
  onClearContext: Mock<() => void>;
  onOpenEarlierChat: Mock<(id: string) => void>;
  onClose: Mock<() => void>;
}

function makeCallbacks(): Callbacks {
  return {
    onContinueOn: vi.fn(),
    onSelectModel: vi.fn(),
    onConnectProvider: vi.fn(),
    onDeleteEarlierChat: vi.fn(),
    onToggleBackupEntry: vi.fn(),
    onMoveBackupEntry: vi.fn(),
    onSetBackupMode: vi.fn(),
    onOpenSettings: vi.fn(),
    onOpenActivity: vi.fn(),
    onClearContext: vi.fn(),
    onOpenEarlierChat: vi.fn(),
    onClose: vi.fn(),
  };
}

const longName =
  "Research and planning for the international launch and all future product updates";
const longProvider = "Anthropic Claude Code through the corporate gateway (EU region, shared)";

interface Scenario {
  /** Runs after mount, for states that need a click such as an open menu. */
  afterMount?: () => Promise<void>;
  name: string;
  apply: (props: BotPanelProps) => BotPanelProps;
  disclosure?: NonNullable<BotPanelProps["defaultDisclosure"]>;
  motion?: "reduced" | "full";
}

const ALL_OPEN = { capabilities: true, activity: true, chat: true, earlier: true };

const scenarios: Scenario[] = [
  {
    name: "routing",
    apply: (props) => ({ ...props, model: codexModel }),
    disclosure: ALL_OPEN,
  },
  {
    name: "automatic",
    apply: (props) => ({ ...props, backups: automaticBackups }),
    disclosure: ALL_OPEN,
  },
  { name: "off", apply: (props) => ({ ...props, backups: offBackups }) },
  { name: "unavailable", apply: (props) => ({ ...props, backups: unavailableBackups }) },
  {
    name: "current-card",
    apply: (props) => props,
    disclosure: { backups: false, computer: false },
  },
  {
    name: "picker-open",
    apply: (props) => props,
    disclosure: { backups: false },
    afterMount: async () => {
      await openOnModels("model-provider-claude-primary", "model-row-claude-primary-sonnet");
    },
  },
  {
    name: "picker-open-other-provider",
    apply: (props) => ({ ...props, model: codexModel }),
    disclosure: { backups: false },
    afterMount: async () => {
      await openOnModels("model-provider-codex-team", "model-row-codex-team-gpt-mini");
    },
  },
  {
    name: "pending",
    apply: (props) => ({ ...props, switchState: "pending" }),
    motion: "full",
  },
  {
    name: "error",
    apply: (props) => ({
      ...props,
      switchState: "error",
      errorMessage:
        "Codex did not accept the conversation. Nothing changed; you are still on Opus 4.7.",
    }),
  },
  { name: "unsupported", apply: (props) => ({ ...props, switchState: "unsupported" }) },
  {
    name: "unsupported-open",
    apply: (props) => ({ ...props, switchState: "unsupported" }),
    disclosure: { backups: false },
    afterMount: async () => {
      await openOnModels("model-provider-claude-primary", "model-row-claude-primary-sonnet");
    },
  },
  {
    name: "earlier-menu",
    apply: (props) => props,
    disclosure: { backups: false, computer: false, chat: true, earlier: true },
    afterMount: async () => {
      await page.getByTestId("bot-panel-earlier-options-e2").click();
      await expect.element(page.getByText("Delete chat", { exact: true })).toBeVisible();
    },
  },
  {
    name: "longnames",
    apply: (props) => ({
      ...props,
      bot: { id: "long", name: longName, subtitle: "A very long role description for this bot" },
      model: {
        ...claudeModel,
        providerLabel: longProvider,
        keyLabel: "Primary key for the shared engineering organization account",
        modelLabel: "Opus 4.7 with the million token context window and extras",
      },
      providers: [
        {
          ...providers[0],
          label: longProvider,
          keys: [
            {
              ...providers[0].keys[0],
              label: "Primary key for the shared engineering organization account",
              detail: "sk-...4f2a on the second floor build machine in the east wing",
              models: [
                { id: "opus", label: "Opus 4.7 with the million token context window and extras" },
                ...providers[0].keys[0].models.slice(1),
              ],
            },
            ...providers[0].keys.slice(1),
          ],
        },
        ...providers.slice(1),
      ],
      backups: {
        ...routingBackups,
        entries: routingBackups.entries.map((entry) =>
          Object.assign({}, entry, {
            label: `${entry.label} for the shared engineering organization account`,
            providerLabel: longProvider,
          }),
        ),
      },
      rows: [
        {
          id: "computer",
          group: "computer",
          label: "Computer",
          value: "Jon's Studio Mac in the second floor office",
        },
        {
          id: "source",
          group: "computer",
          label: "Source",
          value: "~/Documents/Research/Launch/International/Notes",
        },
        {
          id: "spaces",
          group: "spaces",
          label: "Linked Spaces",
          value: "Launch, Research, Partnerships, Legal, Finance, Support",
        },
      ],
      earlierChats: [
        { id: "e1", title: `${longName} (week 3 follow ups)`, updatedAt: NOW - 2 * DAY },
        { id: "e2", title: "Launch checklist", updatedAt: NOW - 5 * 60 * MIN },
      ],
    }),
    disclosure: ALL_OPEN,
  },
  {
    name: "empty-earlier",
    apply: (props) => ({
      ...props,
      earlierChats: [],
      onClearContext: undefined,
      clearContextUnavailableReason: "Clear context needs a newer Amble on this computer.",
    }),
    disclosure: { backups: false, chat: true, earlier: true },
  },
  {
    name: "collapsed",
    apply: (props) => props,
    disclosure: {
      model: false,
      backups: false,
      computer: false,
      capabilities: false,
      activity: false,
      chat: false,
    },
  },
];

// ---------------------------------------------------------------------------------------------
// Harness

function ChatStandIn({ dark }: { dark: boolean }) {
  const line = dark ? "#2a2a2e" : "#ececf0";
  const bubble = dark ? "#222226" : "#f4f4f5";
  const text = dark ? "#9a9aa2" : "#71717a";
  return (
    <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
      <div
        style={{
          height: 52,
          borderBottom: `1px solid ${line}`,
          display: "flex",
          alignItems: "center",
          padding: "0 16px",
          color: text,
          fontSize: 14,
        }}
      >
        Chat
      </div>
      <div
        style={{
          flex: 1,
          padding: 24,
          display: "flex",
          flexDirection: "column",
          gap: 12,
          alignItems: "flex-start",
        }}
      >
        <div
          style={{
            background: bubble,
            borderRadius: 12,
            padding: "12px 16px",
            width: 420,
            height: 56,
          }}
        />
        <div
          style={{
            background: bubble,
            borderRadius: 12,
            padding: "12px 16px",
            width: 560,
            height: 96,
            alignSelf: "flex-end",
          }}
        />
        <div
          style={{
            background: bubble,
            borderRadius: 12,
            padding: "12px 16px",
            width: 360,
            height: 40,
          }}
        />
      </div>
    </div>
  );
}

interface Handle {
  container: HTMLDivElement;
  callbacks: Callbacks;
  update: (next: (props: BotPanelProps) => BotPanelProps) => Promise<void>;
  cleanup: () => Promise<void>;
}

const SAFE_INSETS = { top: 0, left: 0, right: 0, bottom: 0 };
const FILL = { flex: 1, flexDirection: "row" as const };

async function mount(
  width: number,
  height: number,
  mode: "light" | "dark",
  scenario: Pick<Scenario, "apply" | "disclosure" | "motion" | "afterMount">,
  withClose = width < 720,
): Promise<Handle> {
  await i18n.changeLanguage("en");
  appearance.mode = mode;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, height);
  // The panel follows the system setting, so drive it the way a user would.
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      {
        name: "prefers-reduced-motion",
        value: scenario.motion === "full" ? "no-preference" : "reduce",
      },
    ],
  });
  const cb = makeCallbacks();
  const compact = width < 720;
  const initial = scenario.apply({
    ...baseProps(cb),
    compact,
    onClose: withClose ? cb.onClose : undefined,
    defaultDisclosure: scenario.disclosure,
  });
  let setProps: (next: (props: BotPanelProps) => BotPanelProps) => void = () => undefined;
  function Fixture() {
    const [props, set] = useState(initial);
    const frame = useMemo(() => ({ x: 0, y: 0, width, height }), []);
    setProps = (next) => set((current) => next(current));
    return (
      <SafeAreaInsetsContext.Provider value={SAFE_INSETS}>
        <SafeAreaFrameContext.Provider value={frame}>
          <GestureHandlerRootView style={FILL}>
            <KeyboardActionDispatcherProvider>
              <BottomSheetModalProvider>
                <ReducedMotionConfig
                  mode={scenario.motion === "full" ? ReduceMotion.Never : ReduceMotion.Always}
                />
                {compact ? null : <ChatStandIn dark={mode === "dark"} />}
                <BotPanel {...props} />
              </BottomSheetModalProvider>
            </KeyboardActionDispatcherProvider>
          </GestureHandlerRootView>
        </SafeAreaFrameContext.Provider>
      </SafeAreaInsetsContext.Provider>
    );
  }
  const container = document.createElement("div");
  Object.assign(container.style, {
    height: "100vh",
    width: "100%",
    display: "flex",
    background: mode === "dark" ? "#171717" : "#ffffff",
  });
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<Fixture />));
  return {
    container,
    callbacks: cb,
    update: async (next) => {
      await act(async () => setProps(next));
    },
    cleanup: async () => {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    },
  };
}

const idle = { apply: (props: BotPanelProps) => props };

function rect(element: Element) {
  return element.getBoundingClientRect();
}

/** Nothing inside the panel may spill past its right edge, and the panel must not scroll sideways. */
function expectContained(panel: Element) {
  const box = rect(panel);
  expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth + 1);
  for (const node of panel.querySelectorAll("*")) {
    const inner = rect(node);
    if (inner.width === 0 || inner.height === 0) continue;
    expect(
      inner.right,
      `${node.tagName} ${node.textContent?.slice(0, 40)} right`,
    ).toBeLessThanOrEqual(box.right + 1);
    expect(
      inner.left,
      `${node.tagName} ${node.textContent?.slice(0, 40)} left`,
    ).toBeGreaterThanOrEqual(box.left - 1);
  }
}

function expectTouchTargets(panel: Element) {
  for (const control of panel.querySelectorAll("button, [role='button']")) {
    const box = rect(control);
    if (box.height === 0) continue;
    expect(
      box.height,
      `${control.getAttribute("aria-label") ?? control.textContent} height`,
    ).toBeGreaterThanOrEqual(43.5);
  }
}

// ---------------------------------------------------------------------------------------------
// Visual evidence

test.each([
  [1440, "light"],
  [1440, "dark"],
  [390, "light"],
  [390, "dark"],
] as const)(
  "capture Bot panel states at %s %s",
  async (width, mode) => {
    for (const scenario of scenarios) {
      // Scenarios that open every section need a taller page to show all of it.
      const tall = Boolean(scenario.disclosure?.chat && scenario.disclosure.capabilities);
      let height = 1250;
      if (tall) height = width === 1440 ? 1700 : 2400;
      else if (width === 390) height = 1350;
      const handle = await mount(width, height, mode, scenario);
      try {
        await scenario.afterMount?.();
        const panel = page.getByTestId("bot-panel").element();
        expectContained(panel);
        if (width === 390) {
          expectTouchTargets(panel);
        } else {
          expect(rect(panel).width).toBe(320);
        }
        // Park the pointer on neutral chrome so no row carries a hover fill into the capture.
        // An open menu has a backdrop over the page, so only park the pointer without one.
        const overlay =
          scenario.name === "earlier-menu" ||
          scenario.name.startsWith("picker") ||
          scenario.name === "unsupported-open";
        if (!overlay) await page.getByRole("heading").first().hover();
        await page.screenshot({ path: `${OUT}/panel-${scenario.name}-${width}-${mode}.png` });
      } finally {
        await handle.cleanup();
      }
    }
  },
  180000,
);

test("pending shows a spinner, or a static glyph under reduced motion", async () => {
  const full = await mount(390, 900, "light", {
    apply: (props) => ({ ...props, switchState: "pending" }),
    motion: "full",
  });
  try {
    await expect.element(page.getByTestId("combined-model-selector")).toBeDisabled();
    expect(full.container.querySelector("[role='progressbar']")).not.toBeNull();
    expect(full.container.querySelector(".lucide-loader")).toBeNull();
  } finally {
    await full.cleanup();
  }
  const reduced = await mount(390, 900, "light", {
    apply: (props) => ({ ...props, switchState: "pending" }),
  });
  try {
    await expect.element(page.getByTestId("combined-model-selector")).toBeDisabled();
    await expect.poll(() => reduced.container.querySelector(".lucide-loader")).not.toBeNull();
    expect(reduced.container.querySelector("[role='progressbar']")).toBeNull();
  } finally {
    await reduced.cleanup();
  }
});

// ---------------------------------------------------------------------------------------------
// Behaviour

const trigger = () => page.getByTestId("combined-model-selector");
const byId = (id: string) => page.getByTestId(id);

async function openPicker() {
  await trigger().click();
  await expect.element(byId("model-search-input")).toBeVisible();
}
/** The wide popover has no step back: every connection stays listed beside the models. */
async function expectProviderRail() {
  await expect.element(byId("model-picker-rail")).toBeVisible();
}

test("Model: the card is the composer's model picker, opening on the current provider's models", async () => {
  const handle = await mount(1440, 1100, "light", idle);
  try {
    await expect.element(trigger()).toHaveAccessibleName("Select model (Opus 4.7)");
    const card = byId("bot-panel-model-selector").element();
    expect(card.textContent).toContain("Opus 4.7");
    expect(card.textContent).toContain("Claude Code · Primary key");
    expect(card.textContent).toContain("Ready");
    expect(byId("model-search-input").elements()).toHaveLength(0);
    await openPicker();
    for (const model of ["opus", "sonnet", "haiku"]) {
      await expect.element(byId(`model-row-claude-primary-${model}`)).toBeVisible();
    }
  } finally {
    await handle.cleanup();
  }
});

test("Model: every connection the host lists is in the picker, unavailable ones with their reason", async () => {
  const handle = await mount(1440, 1100, "light", idle);
  try {
    await openPicker();
    await expectProviderRail();
    for (const id of ["claude-primary", "claude-account", "claude-spare", "codex-team"]) {
      await expect.element(byId(`model-provider-${id}`)).toBeVisible();
    }
    // An unavailable connection stays listed; opening it shows why.
    await byId("model-provider-claude-spare").click();
    await expect
      .element(page.getByText("This key was rejected. Check it in Connections."))
      .toBeVisible();
    await expectProviderRail();
    await byId("model-provider-gemini-free").click();
    await expect
      .element(page.getByText("Sign in to Gemini on this computer to use it."))
      .toBeVisible();
  } finally {
    await handle.cleanup();
  }
});

test("Model: onSelectModel gets the whole target for every pick and the current model is a no-op", async () => {
  const handle = await mount(1440, 1100, "light", idle);
  try {
    // Same connection: an ordinary model change.
    await openPicker();
    await byId("model-row-claude-primary-sonnet").click();
    expect(handle.callbacks.onSelectModel).toHaveBeenLastCalledWith({
      providerId: "claude",
      keyId: "claude-primary",
      modelId: "sonnet",
    });
    // Another connection of the same provider.
    await openPicker();
    await expectProviderRail();
    await byId("model-provider-claude-account").click();
    await byId("model-row-claude-account-sonnet").click();
    expect(handle.callbacks.onSelectModel).toHaveBeenLastCalledWith({
      providerId: "claude",
      keyId: "claude-account",
      modelId: "sonnet",
    });
    // Another provider.
    await openPicker();
    await expectProviderRail();
    await byId("model-provider-codex-team").click();
    await byId("model-row-codex-team-gpt-mini").click();
    expect(handle.callbacks.onSelectModel).toHaveBeenLastCalledWith({
      providerId: "codex",
      keyId: "codex-team",
      modelId: "gpt-mini",
    });
    expect(handle.callbacks.onSelectModel).toHaveBeenCalledTimes(3);
    expect(handle.callbacks.onContinueOn).not.toHaveBeenCalled();
    // Current provider, connection and model: nothing happens and the picker closes.
    await openPicker();
    await byId("model-row-claude-primary-opus").click();
    expect(handle.callbacks.onSelectModel).toHaveBeenCalledTimes(3);
    expect(byId("model-search-input").elements()).toHaveLength(0);
  } finally {
    await handle.cleanup();
  }
});

test("Model: the deprecated onContinueOn alias gets (keyId, modelId) for another provider only", async () => {
  const handle = await mount(1440, 1100, "light", {
    apply: (props) => ({ ...props, onSelectModel: undefined }),
  });
  try {
    await openPicker();
    await byId("model-row-claude-primary-sonnet").click();
    expect(handle.callbacks.onContinueOn).not.toHaveBeenCalled();
    await openPicker();
    await expectProviderRail();
    await byId("model-provider-codex-team").click();
    await byId("model-row-codex-team-gpt-mini").click();
    expect(handle.callbacks.onContinueOn).toHaveBeenCalledTimes(1);
    expect(handle.callbacks.onContinueOn).toHaveBeenCalledWith("codex-team", "gpt-mini");
  } finally {
    await handle.cleanup();
  }
});

test("Model: Amble Routing stays in the picker as unavailable, with its reason, and is never a target", async () => {
  const handle = await mount(1440, 1100, "light", {
    apply: (props) => ({
      ...props,
      modelPicker: {
        ...props.modelPicker,
        providers: [
          ...props.modelPicker.providers,
          {
            id: "amble-routing",
            label: "Amble Routing",
            modelSelection: {
              kind: "models",
              rows: [
                {
                  favoriteKey: "amble-routing:auto",
                  provider: "amble-routing",
                  providerLabel: "Amble Routing",
                  modelId: "auto",
                  modelLabel: "Automatic",
                },
              ],
            },
          },
        ],
      },
    }),
  });
  try {
    await openPicker();
    await expectProviderRail();
    await expect.element(byId("model-provider-amble-routing")).toBeVisible();
    await byId("model-provider-amble-routing").click();
    await expect
      .element(page.getByText("Amble Routing is set up under Backups, not picked as a model."))
      .toBeVisible();
    expect(handle.callbacks.onSelectModel).not.toHaveBeenCalled();
  } finally {
    await handle.cleanup();
  }
});

test("Model: unsupported keeps picks under the current connection and marks everything else", async () => {
  const withSelect = await mount(1440, 1100, "light", {
    apply: (props) => ({ ...props, switchState: "unsupported" }),
  });
  try {
    await expect
      .element(
        page.getByText("This computer needs an update to switch provider in a chat.", {
          exact: true,
        }),
      )
      .toBeVisible();
    await expect.element(trigger()).toBeEnabled();
    await openPicker();
    await byId("model-row-claude-primary-haiku").click();
    expect(withSelect.callbacks.onSelectModel).toHaveBeenCalledWith({
      providerId: "claude",
      keyId: "claude-primary",
      modelId: "haiku",
    });
    await openPicker();
    await expectProviderRail();
    await byId("model-provider-claude-account").click();
    await expect.element(page.getByText("Needs a computer update")).toBeVisible();
  } finally {
    await withSelect.cleanup();
  }
  const legacy = await mount(1440, 1100, "light", {
    apply: (props) => ({ ...props, switchState: "unsupported", onSelectModel: undefined }),
  });
  try {
    await expect.element(trigger()).toBeDisabled();
  } finally {
    await legacy.cleanup();
  }
});

test("Model: the connect button calls onConnectProvider", async () => {
  const handle = await mount(1440, 1100, "light", idle);
  try {
    await byId("bot-panel-connect-provider").click();
    expect(handle.callbacks.onConnectProvider).toHaveBeenCalledTimes(1);
  } finally {
    await handle.cleanup();
  }
});

test("Model: pending disables the card; an error is announced and leaves the card usable", async () => {
  const pending = await mount(1440, 1100, "light", {
    apply: (props) => ({ ...props, switchState: "pending" }),
  });
  try {
    await expect.element(trigger()).toBeDisabled();
  } finally {
    await pending.cleanup();
  }
  const failed = await mount(1440, 1100, "light", {
    apply: (props) => ({
      ...props,
      switchState: "error",
      errorMessage: "Host refused the switch.",
    }),
  });
  try {
    await expect.element(page.getByRole("alert")).toHaveTextContent("Host refused the switch.");
    await expect.element(trigger()).toBeEnabled();
  } finally {
    await failed.cleanup();
  }
});

test("Backups: order, enable switches, active marker in words, and no invented failover", async () => {
  const handle = await mount(1440, 1100, "light", idle);
  try {
    await expect
      .element(page.getByText("Amble Routing is on for this chat", { exact: true }))
      .toBeVisible();
    // The active entry is named in words, not only marked by colour.
    const active = page.getByTestId("bot-panel-entry-team").element();
    expect(active.textContent).toContain("Active");
    await expect
      .element(
        page.getByText("Switched from Primary key to Team Codex plan 12 min ago", { exact: true }),
      )
      .toBeVisible();
    await page
      .getByRole("switch", { name: "Use Gemini free tier as a backup", exact: true })
      .click();
    expect(handle.callbacks.onToggleBackupEntry).toHaveBeenCalledWith("free", true);
    await page.getByRole("button", { name: "Move Team Codex plan up", exact: true }).click();
    expect(handle.callbacks.onMoveBackupEntry).toHaveBeenCalledWith("team", "up");
    await expect
      .element(page.getByRole("button", { name: "Move Primary key up", exact: true }))
      .toBeDisabled();
    await expect
      .element(page.getByRole("button", { name: "Move Gemini free tier down", exact: true }))
      .toBeDisabled();
    // A failed entry without a failover record must not produce a failover message.
    await handle.update((props) => ({
      ...props,
      backups: { ...props.backups, failoverHappened: undefined },
    }));
    expect(page.getByText("Switched from", { exact: false }).elements()).toHaveLength(0);
  } finally {
    await handle.cleanup();
  }
});

test("Backups: modes explain themselves and offer one action", async () => {
  const automatic = await mount(1440, 1100, "light", {
    apply: (props) => ({ ...props, backups: automaticBackups }),
  });
  try {
    await expect
      .element(
        page.getByText("Automatic key switching is on, which replaces Routing", { exact: true }),
      )
      .toBeVisible();
    // Entries stay readable but inert while Routing is not the active mode.
    await expect
      .element(page.getByRole("switch", { name: "Use Anthropic key 1 as a backup", exact: true }))
      .toHaveAttribute("aria-disabled", "true");
    await page.getByRole("button", { name: "Use Amble Routing instead", exact: true }).click();
    expect(automatic.callbacks.onSetBackupMode).toHaveBeenCalledWith("routing");
  } finally {
    await automatic.cleanup();
  }
  const off = await mount(1440, 1100, "light", {
    apply: (props) => ({ ...props, backups: offBackups }),
  });
  try {
    await expect.element(page.getByText("Backups are off", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Turn on Amble Routing", exact: true }).click();
    expect(off.callbacks.onSetBackupMode).toHaveBeenCalledWith("routing");
  } finally {
    await off.cleanup();
  }
  const unavailable = await mount(1440, 1100, "light", {
    apply: (props) => ({ ...props, backups: unavailableBackups, onSetBackupMode: undefined }),
  });
  try {
    await expect.element(page.getByText("Backups are unavailable", { exact: true })).toBeVisible();
    await expect
      .element(page.getByTestId("bot-panel-backup-reason"))
      .toHaveTextContent("This computer needs an update before it can offer backups for a chat.");
    expect(page.getByRole("button", { name: /Amble Routing/ }).elements()).toHaveLength(0);
  } finally {
    await unavailable.cleanup();
  }
});

test("Settings, capabilities, activity and chat rows call their owners", async () => {
  const handle = await mount(1440, 1100, "light", { ...idle, disclosure: ALL_OPEN });
  try {
    await page.getByRole("button", { name: "Computer: Studio Mac", exact: true }).click();
    await page
      .getByRole("button", { name: "Linked Spaces: Launch, Research, +1", exact: true })
      .click();
    await page.getByRole("button", { name: "Edit capability limits", exact: true }).click();
    await page.getByRole("button", { name: "Open all settings", exact: true }).click();
    expect(handle.callbacks.onOpenSettings.mock.calls.map(([group]) => group)).toEqual([
      "computer",
      "spaces",
      "capabilities",
      "all",
    ]);
    await page.getByRole("button", { name: "Schedules: 3", exact: true }).click();
    expect(handle.callbacks.onOpenActivity).toHaveBeenCalledWith("schedules");
    await page.getByRole("button", { name: "Clear context", exact: true }).click();
    expect(handle.callbacks.onClearContext).toHaveBeenCalledTimes(1);
    await page
      .getByRole("button", {
        name: "Open earlier conversation: Launch checklist review",
        exact: true,
      })
      .click();
    expect(handle.callbacks.onOpenEarlierChat).toHaveBeenCalledWith("e2");
    // Newest first.
    const titles = [
      ...handle.container.querySelectorAll("[data-testid^='bot-panel-earlier-e']"),
    ].map((node) => node.getAttribute("data-testid"));
    expect(titles).toEqual([
      "bot-panel-earlier-e2",
      "bot-panel-earlier-e1",
      "bot-panel-earlier-e3",
    ]);
  } finally {
    await handle.cleanup();
  }
});

test("Chat: Clear context is hidden without a handler; the reason shows when given; empty list says so", async () => {
  const handle = await mount(1440, 1100, "light", {
    apply: (props) => ({
      ...props,
      earlierChats: [],
      onClearContext: undefined,
      clearContextUnavailableReason: "Clear context needs a newer Amble on this computer.",
    }),
    disclosure: { chat: true, earlier: true },
  });
  try {
    expect(page.getByRole("button", { name: "Clear context" }).elements()).toHaveLength(0);
    await expect
      .element(
        page.getByText("Clear context needs a newer Amble on this computer.", { exact: true }),
      )
      .toBeVisible();
    await expect.element(page.getByText("No earlier conversations", { exact: true })).toBeVisible();
    await handle.update((props) => ({ ...props, clearContextUnavailableReason: undefined }));
    expect(
      page.getByText("Clear context needs a newer Amble", { exact: false }).elements(),
    ).toHaveLength(0);
  } finally {
    await handle.cleanup();
  }
});

test("Disclosure state survives prop changes, collapsing, and a new data identity", async () => {
  const handle = await mount(1440, 1100, "light", idle);
  try {
    const backupsToggle = page.getByTestId("bot-panel-section-backups-toggle");
    await backupsToggle.click();
    await expect.element(backupsToggle).toHaveAttribute("aria-expanded", "false");
    await page.getByTestId("bot-panel-section-chat-toggle").click();
    await page.getByTestId("bot-panel-earlier-toggle").click();
    await expect.element(page.getByTestId("bot-panel-earlier-e1")).toBeVisible();

    // New props with new identities, as a data refresh would deliver.
    await handle.update((props) => ({
      ...props,
      model: { ...props.model },
      providers: props.providers.map((provider) => ({ ...provider })),
      backups: { ...props.backups, entries: props.backups.entries.map((entry) => ({ ...entry })) },
      earlierChats: [...props.earlierChats],
      bot: { ...props.bot, name: "Researcher" },
      defaultDisclosure: { backups: true, chat: false },
    }));
    await expect.element(backupsToggle).toHaveAttribute("aria-expanded", "false");
    await expect.element(page.getByTestId("bot-panel-earlier-e1")).toBeVisible();
    await expect.element(trigger()).toHaveAccessibleName("Select model (Opus 4.7)");

    // Collapse and reopen Chat: the Earlier conversations choice inside it is remembered.
    const chatToggle = page.getByTestId("bot-panel-section-chat-toggle");
    await chatToggle.click();
    expect(page.getByTestId("bot-panel-earlier-e1").elements()).toHaveLength(0);
    await chatToggle.click();
    await expect.element(page.getByTestId("bot-panel-earlier-e1")).toBeVisible();
  } finally {
    await handle.cleanup();
  }
});

test("Keyboard: sections and rows are reachable and operable with Enter and Space", async () => {
  const handle = await mount(1440, 1100, "light", idle);
  try {
    const toggle = page.getByTestId("bot-panel-section-computer-toggle").element() as HTMLElement;
    toggle.focus();
    await userEvent.keyboard("{Enter}");
    await expect
      .element(page.getByTestId("bot-panel-section-computer-toggle"))
      .toHaveAttribute("aria-expanded", "false");
    await userEvent.keyboard(" ");
    await expect
      .element(page.getByTestId("bot-panel-section-computer-toggle"))
      .toHaveAttribute("aria-expanded", "true");
    const settings = page.getByTestId("bot-panel-open-settings").element() as HTMLElement;
    settings.focus();
    await userEvent.keyboard("{Enter}");
    expect(handle.callbacks.onOpenSettings).toHaveBeenCalledWith("all");
  } finally {
    await handle.cleanup();
  }
});

test("Compact: close button is 44px and calls onClose; docked layout has no close button", async () => {
  const compact = await mount(390, 900, "light", idle);
  try {
    const close = page.getByRole("button", { name: "Close bot panel", exact: true });
    const box = rect(close.element());
    expect(box.width).toBeGreaterThanOrEqual(43.5);
    expect(box.height).toBeGreaterThanOrEqual(43.5);
    await close.click();
    expect(compact.callbacks.onClose).toHaveBeenCalledTimes(1);
    for (const control of compact.container.querySelectorAll("[role='switch']")) {
      expect(rect(control).height, "switch touch target").toBeGreaterThanOrEqual(43.5);
    }
  } finally {
    await compact.cleanup();
  }
  const docked = await mount(1440, 900, "light", idle, true);
  try {
    expect(page.getByRole("button", { name: "Close bot panel" }).elements()).toHaveLength(0);
  } finally {
    await docked.cleanup();
  }
});

test("Collapsed sections show a quiet summary with counts", async () => {
  const handle = await mount(1440, 900, "light", {
    apply: (props) => props,
    disclosure: { model: false, backups: false, computer: false, chat: false },
  });
  try {
    await expect.element(page.getByText("Routing, 3", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Opus 4.7", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Studio Mac", { exact: true })).toBeVisible();
    await expect.element(page.getByText("3 earlier", { exact: true })).toBeVisible();
    await expect.element(page.getByText("2 running", { exact: true })).toBeVisible();
  } finally {
    await handle.cleanup();
  }
});

test("Backups: an empty list says so and points at model settings", async () => {
  const handle = await mount(1440, 900, "light", {
    apply: (props) => ({ ...props, backups: { mode: "routing", entries: [] } }),
  });
  try {
    await expect
      .element(page.getByText("No backups in the list yet", { exact: true }))
      .toBeVisible();
    await page.getByRole("button", { name: "Open model settings", exact: true }).click();
    expect(handle.callbacks.onOpenSettings).toHaveBeenCalledWith("models");
  } finally {
    await handle.cleanup();
  }
});

test.each([1440, 390] as const)(
  "Earlier conversations: the options menu deletes through onDeleteEarlierChat at %s",
  async (width) => {
    const handle = await mount(width, 1100, "light", {
      apply: (props) => props,
      disclosure: { chat: true, earlier: true },
    });
    try {
      const earlierTrigger = page.getByTestId("bot-panel-earlier-options-e1");
      if (width === 390) expect(rect(earlierTrigger.element()).height).toBeGreaterThanOrEqual(43.5);
      await earlierTrigger.click();
      await page.getByText("Delete chat", { exact: true }).click();
      expect(handle.callbacks.onDeleteEarlierChat).toHaveBeenCalledWith("e1");
    } finally {
      await handle.cleanup();
    }
  },
);

test.each([
  [1440, 640],
  [390, 700],
] as const)(
  "The footer stays pinned and never covers the last row at %s",
  async (width, height) => {
    const handle = await mount(width, height, "dark", {
      apply: (props) => props,
      disclosure: ALL_OPEN,
    });
    try {
      const panel = page.getByTestId("bot-panel").element();
      const scroller = [...panel.querySelectorAll<HTMLElement>("*")].find(
        (node) =>
          node.scrollHeight > node.clientHeight + 4 &&
          ["auto", "scroll"].includes(getComputedStyle(node).overflowY),
      );
      expect(scroller, "the panel body scrolls").toBeDefined();
      const footer = page.getByTestId("bot-panel-open-settings").element();
      expect(rect(footer).bottom).toBeLessThanOrEqual(rect(panel).bottom + 1);
      scroller!.scrollTop = scroller!.scrollHeight;
      await expect
        .poll(() => rect(page.getByTestId("bot-panel-earlier-e3").element()).bottom)
        .toBeLessThanOrEqual(rect(footer).top + 1);
    } finally {
      await handle.cleanup();
    }
  },
);
