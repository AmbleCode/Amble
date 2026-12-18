import React, { act } from "react";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { currentTheme, setVisualTheme } from "./visual-theme";
import { darkTheme, lightTheme, type Theme } from "@/styles/theme";
import { RemoteModelsSection } from "./section";
import { useRemoteModelFailures } from "./failure-state";
vi.mock("expo-router", () => ({ router: { push: vi.fn(), replace: vi.fn() } }));

/**
 * Real-theme appearance evidence for the "Models across computers" section. The
 * unistyles mock resolves styles against whichever theme the test has selected,
 * so one file can capture both schemes instead of baking light in at import.
 */
vi.mock("react-native-unistyles", async () => {
  const { currentTheme: theme } = await import("./visual-theme");
  // Styles are created once at import, so each style object resolves its
  // properties against the theme in force when the property is read.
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
      }: {
        uniProps?: (theme: unknown) => object;
      } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
  };
});

const fixture = vi.hoisted(() => {
  const EXECUTION = "this-mac";
  const WORKSTATION = "workstation";
  const MINI = "studio-mini";
  const state = {
    offline: new Set<string>([MINI]),
    ownerAccounts: false,
    // Current computers never advertise model lending; only an older one does.
    olderHostLending: false,
    scenario: "owner-offline" as
      | "owner-offline"
      | "online-empty"
      | "no-paired"
      | "developer-only"
      | "lender",
  };
  const remoteModelsClient = (sourceProviders: string[]) => ({
    remoteModels: {
      lending: {
        get: async () => ({
          grant: [{ provider: "opencode" }, { provider: "claude", model: "claude-model-1" }],
          defaultLimits: { concurrent: 2, perDay: 100 },
          limits: { developer: { perDay: 10 } },
          developers: [{ principalId: "developer", label: "Alexandra from the design studio" }],
          migratedGrant: true,
          eligibility: [
            {
              provider: "opencode",
              allowed: true,
              reason: "Available for lending.",
            },
            {
              provider: "claude",
              allowed: false,
              reason: "Account access cannot be lent.",
            },
          ],
        }),
        set: async (settings: unknown) => settings,
        activity: async () => ({
          active: [
            {
              requestId: "run-1",
              principalId: "developer",
              principalLabel: "Alexandra from the design studio",
              provider: "opencode",
              model: "an-extraordinarily-long-model-name-for-compact-layout",
              startedAt: new Date().toISOString(),
            },
          ],
          history: [
            {
              requestId: "old-1",
              principalId: "developer",
              principalLabel: "Alexandra from the design studio",
              provider: "opencode",
              model: "sample-model",
              startedAt: "2026-09-28T11:00:00.000Z",
              endedAt: "2026-09-28T11:01:00.000Z",
              outcome: "completed",
              inputTokens: 42,
            },
          ],
          nextCursor: undefined,
        }),
        stop: async () => ({ stopped: 1 }),
      },
      getSelections: async () => ({
        selections:
          state.scenario === "no-paired"
            ? []
            : [
                { sourceServerId: "workstation", provider: "claude", model: "claude-model-1" },
                { sourceServerId: "studio-mini", provider: "claude", model: "mini-claude-model-1" },
                { sourceServerId: "studio-mini", provider: "claude", model: "mini-claude-model-2" },
              ],
        sourceProviders:
          state.scenario === "online-empty"
            ? []
            : sourceProviders.concat(state.ownerAccounts ? ["codex"] : []),
      }),
      setSelections: async ({ selections }: { selections: unknown[] }) => ({ selections }),
    },
  });
  const names = [
    "Claude Opus 4.6",
    "Claude Sonnet 4.6",
    "Claude Haiku 4.5",
    "Gemini 3.1 Pro",
    "GPT-5 Codex",
    "DeepSeek V4",
    "Llama 4 Scout",
    "Qwen 3 Max",
  ];
  const models = (prefix: string, count: number) =>
    Array.from({ length: count }, (_, index) => ({
      id: `${prefix}-model-${index + 1}`,
      label: names[index % names.length],
      isSelectable: true,
    }));
  return {
    EXECUTION,
    WORKSTATION,
    MINI,
    state,
    emptySnapshot: [] as unknown[],
    refresh: async () => undefined,
    // Stable per computer: a fresh object each render would re-run the section's
    // selection load, and the snapshot effect, on every render.
    clients: {
      [EXECUTION]: remoteModelsClient([]),
      // The source host admits the providers it is willing to serve remotely.
      [WORKSTATION]: remoteModelsClient(["claude", "opencode"]),
      [MINI]: remoteModelsClient(["claude"]),
    } as Record<string, unknown>,
    snapshots: {
      [EXECUTION]: [
        {
          provider: "opencode",
          label: "OpenCode",
          enabled: true,
          status: "ready",
          models: models("own-open", 3),
        },
        {
          provider: "claude",
          label: "Claude",
          enabled: true,
          status: "ready",
          models: models("own-claude", 3),
        },
      ],
      [WORKSTATION]: [
        {
          provider: "claude",
          label: "Claude",
          enabled: true,
          status: "ready",
          models: models("claude", 14),
        },
        {
          provider: "opencode",
          label: "OpenCode",
          enabled: true,
          status: "ready",
          models: models("opencode", 23),
        },
        {
          provider: "codex",
          label: "Codex",
          enabled: true,
          status: "ready",
          models: [{ id: "gpt-5-codex", label: "GPT-5 Codex", isSelectable: true }],
        },
        {
          provider: "copilot",
          label: "Copilot",
          enabled: true,
          status: "ready",
          models: [],
        },
        {
          provider: "kimi",
          label: "Kimi",
          enabled: true,
          status: "ready",
          models: [],
        },
        {
          provider: "amble-ai",
          label: "Amble AI",
          enabled: true,
          status: "ready",
          models: [],
        },
        {
          provider: "pi",
          label: "Pi",
          enabled: false,
          status: "ready",
          models: [],
        },
        {
          provider: "omp",
          label: "Oh My Pi",
          enabled: false,
          status: "ready",
          models: [],
        },
      ],
      [MINI]: [
        {
          provider: "claude",
          label: "Claude",
          enabled: true,
          status: "ready",
          models: models("mini-claude", 6),
        },
      ],
    },
  };
});

const { EXECUTION: host, WORKSTATION: workstation, MINI: mini } = fixture;

vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({
      sessions: {
        [host]: {
          serverInfo: {
            permissions: fixture.state.scenario === "developer-only" ? [] : ["daemon.manage"],
          },
        },
        [workstation]: {
          serverInfo: {
            permissions:
              fixture.state.scenario === "online-empty" ? ["workspace.write"] : ["daemon.manage"],
          },
        },
      },
    }),
}));

// The shared browser harness replaces react-native-svg with a blank native stub.
// Render the same path geometry as browser SVG so the provider glyphs and the
// computer icon are part of the capture.
/** `dangerouslySetInnerHTML` needs a stable object per capture. */
function innerHtml(html: string) {
  return { __html: html };
}

/** Flatten a react-native style prop into one browser style object. */
function flattenStyle(style: unknown) {
  return Array.isArray(style)
    ? Object.assign({}, ...style.filter((item) => item && typeof item === "object"))
    : style;
}

vi.mock("react-native-svg", async () => ({
  ...(await import("../../../../test-stubs/react-native-svg-elements")),
  default: ({
    children,
    style,
    testID: _testID,
    collapsable: _collapsable,
    ...props
  }: React.SVGProps<SVGSVGElement> & { testID?: string; collapsable?: boolean }) => (
    <svg {...props} style={flattenStyle(style)}>
      {children}
    </svg>
  ),
  Path: ({
    style,
    testID: _testID,
    collapsable: _collapsable,
    ...props
  }: React.SVGProps<SVGPathElement> & { testID?: string; collapsable?: boolean }) => (
    <path {...props} style={flattenStyle(style)} />
  ),
  Circle: ({ style, ...props }: React.SVGProps<SVGCircleElement>) => (
    <circle {...props} style={flattenStyle(style)} />
  ),
  G: (props: React.SVGProps<SVGGElement>) => <g {...props} />,
  Rect: ({ style, ...props }: React.SVGProps<SVGRectElement>) => (
    <rect {...props} style={flattenStyle(style)} />
  ),
  Text: ({ style, ...props }: React.SVGProps<SVGTextElement>) => (
    <text {...props} style={flattenStyle(style)} />
  ),
  SvgXml: ({
    xml,
    x,
    y,
    width,
    height,
  }: {
    xml: string;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
  }) => {
    const source = new DOMParser().parseFromString(xml, "image/svg+xml").documentElement;
    return (
      <svg
        x={x}
        y={y}
        width={width}
        height={height}
        viewBox={source.getAttribute("viewBox") ?? "0 0 24 24"}
        fill={source.getAttribute("fill") ?? undefined}
        stroke={source.getAttribute("stroke") ?? undefined}
        dangerouslySetInnerHTML={innerHtml(source.innerHTML)}
      />
    );
  },
}));

// The browser harness aliases lucide-react-native to a null-icon stub. Render the
// two glyphs this section draws as real SVG so the capture shows the icons.
vi.mock("lucide-react-native", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  const glyph = (paths: React.ReactNode) =>
    function Glyph({ size = 24, color = "currentColor" }: { size?: number; color?: string } = {}) {
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {paths}
        </svg>
      );
    };
  return {
    ...actual,
    Monitor: glyph(
      <>
        <rect x="3" y="4" width="18" height="14" rx="2" />
        <path d="M8 22h8m-4-4v4" />
      </>,
    ),
    X: glyph(
      <>
        <path d="M18 6 6 18" />
        <path d="m6 6 12 12" />
      </>,
    ),
    Check: glyph(<path d="M20 6 9 17l-5-5" />),
    AlertTriangle: glyph(
      <>
        <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
        <path d="M12 9v4" />
        <path d="M12 17h.01" />
      </>,
    ),
  };
});

// The provider glyphs reach the branding barrel, whose logo owns the
// expo-asset native module. The icons this screen shows are vector ones.
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({ uri: "" }) } }));

vi.mock("@/features/models/local-models", async () => ({
  groupLocalModelProviders: (await import("@/features/models/local-models/provider-groups"))
    .groupLocalModelProviders,
  LocalModelsSheet: () => null,
}));

// The policy's barrel re-exports the desktop viewer grants, whose graph the
// browser project cannot parse (a pre-existing transform gap, not this screen).
// The sharing row itself renders for real; only the preview bridge is stubbed.
vi.mock("@/features/mobile-viewer/client-preview", () => ({
  getClientPreviewBridge: () => null,
}));

vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHosts: () => [
    { serverId: host, label: "This MacBook", platform: "macos" },
    ...(fixture.state.scenario === "no-paired"
      ? []
      : [
          { serverId: workstation, label: "Robinson's PC", platform: "windows" },
          { serverId: mini, label: "Studio Mac mini", platform: "macos" },
        ]),
  ],
  useHostRuntimeClient: (serverId: string) => fixture.clients[serverId] ?? null,
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeConnectionStatuses: (serverIds: readonly string[]) =>
    new Map(
      serverIds.map((serverId) => [
        serverId,
        fixture.state.offline.has(serverId) ? "offline" : "online",
      ]),
    ),
}));

vi.mock("@/runtime/host-features", () => ({
  useHostFeature: (_serverId: string, feature: string) =>
    feature !== "modelLending" || fixture.state.olderHostLending,
  useHostFeatureMap: (serverIds: readonly string[]) =>
    new Map(serverIds.map((serverId) => [serverId, true])),
}));

vi.mock("@/hooks/use-providers-snapshot", () => ({
  // A stable snapshot per computer: a fresh array each render would re-run the
  // source's discovery effect forever.
  useProvidersSnapshot: (serverId: string) => ({
    entries: (fixture.snapshots as Record<string, unknown[]>)[serverId] ?? fixture.emptySnapshot,
    isLoading: false,
    isFetching: false,
    supportsSnapshot: true,
    error: null,
    refresh: fixture.refresh,
  }),
}));

vi.mock("@/hooks/use-daemon-config", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useDaemonConfig: () => ({
    config: {
      features: { remoteAccess: { models: { enabled: true, minimumRole: "developer" } } },
      providers: {
        savedMini: {
          extends: "remote",
          label: "Studio Mac mini",
          remoteModels: [
            { sourceServerId: mini, provider: "claude", model: "mini-claude-model-1" },
          ],
        },
      },
    },
    isLoading: false,
    patchConfig: async () => ({
      features: { remoteAccess: { models: { enabled: true, minimumRole: "developer" } } },
    }),
  }),
}));

vi.mock("react-i18next", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-i18next")>();
  return { ...actual, useTranslation: () => ({ t: (key: string) => key }) };
});

vi.mock("@/constants/layout", async (importOriginal) => {
  const { useWindowDimensions } = await import("react-native");
  return {
    ...(await importOriginal<typeof import("@/constants/layout")>()),
    useIsCompactFormFactor: () => useWindowDimensions().width < 720,
    isCompactBreakpoint: (breakpoint?: string) => breakpoint === "xs" || breakpoint === "sm",
  };
});

vi.mock("@/contexts/toast-context", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ show: vi.fn(), error: vi.fn(), copied: vi.fn() }),
}));

// The model browser is the composer's shared picker and drags in native-only
// modules this capture does not exercise. It is never opened here — its own
// browser test covers how it looks — while the trigger that anchors it stays real.
vi.mock("@/components/model-browser", () => ({
  ModelBrowser: () => null,
  useModelBrowser: () => ({
    prepareToOpen: () => undefined,
    reset: () => undefined,
    header: null,
    isProviderView: false,
    desktopFixedHeight: 0,
  }),
}));

vi.mock("@/components/ui/combobox", () => ({
  Combobox: ({ children, open }: { children?: React.ReactNode; open?: boolean }) =>
    open ? <div>{children}</div> : null,
  ComboboxItem: () => null,
}));

// Resolved from this file's directory, so the repository-level output/ directory is
// six levels up, matching the other settings captures.
const OUTPUT = "../../../../../../../output/models-routing/visual";

/**
 * The real settings page frame, so a capture can be compared with the app:
 * `settings-screen.tsx` paints `surface0`, centres a 720px column and insets it
 * by spacing[4] with spacing[6] on top.
 */
const columnStyle = (theme: Theme) => ({
  maxWidth: 720,
  margin: "0 auto",
  padding: theme.spacing[4],
  paddingTop: theme.spacing[6],
  background: theme.colors.surface0,
});

function SettingsColumn({ viewportCapture = false }: { viewportCapture?: boolean }) {
  const captureStyle = React.useMemo(
    () => ({
      height: "100vh",
      overflowY: "auto" as const,
      background: currentTheme().colors.surface0,
    }),
    [],
  );
  const column = (
    <div style={columnStyle(currentTheme())}>
      <RemoteModelsSection serverId={host} />
    </div>
  );
  return viewportCapture ? (
    <div data-testid="models-capture-viewport" style={captureStyle}>
      {column}
    </div>
  ) : (
    column
  );
}

function renderSection(viewportCapture = false) {
  return render(<SettingsColumn viewportCapture={viewportCapture} />);
}

/** This harness cannot stitch a page taller than the viewport, so a capture that
 *  has to show the whole section scrolls it into view in two frames. */
async function scrollToBottom() {
  window.scrollTo(0, document.documentElement.scrollHeight);
  await expect.poll(() => window.scrollY > 0).toBe(true);
}

/** The background actually painted behind an element. */
function backgroundOf(element: Element | null): string {
  return element ? getComputedStyle(element).backgroundColor : "";
}

/** The resolved colour of the first element whose text is exactly `text`. */
function textColor(container: HTMLElement, text: string): string {
  const element = [...container.querySelectorAll<HTMLElement>("[dir='auto']")].find(
    (candidate) => candidate.textContent === text,
  );
  return element ? getComputedStyle(element).color : "";
}

function toRgb(color: string): [number, number, number] {
  const match = color.match(/\d+/g) ?? [];
  return [Number(match[0]), Number(match[1]), Number(match[2])];
}

function relativeLuminance(color: string): number {
  const [r, g, b] = toRgb(color).map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast between two resolved colours; 1 is identical, 21 is the best. */
function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  const [light, dark] = a > b ? [a, b] : [b, a];
  return (light + 0.05) / (dark + 0.05);
}

describe("Models across computers", () => {
  beforeEach(() => {
    useRemoteModelFailures.setState({ bySource: {} });
    setVisualTheme("light");
    fixture.state.scenario = "owner-offline";
    fixture.state.ownerAccounts = false;
    fixture.state.olderHostLending = false;
    fixture.state.offline.clear();
    fixture.state.offline.add(mini);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  for (const theme of ["light", "dark"] as const) {
    test(`offers the Owner's Codex and Claude accounts in ${theme} at desktop and compact widths`, async () => {
      fixture.state.ownerAccounts = true;
      for (const width of [1280, 390]) {
        setVisualTheme(theme);
        await page.viewport(width, 844);
        const view = renderSection();
        await view.findByText(/3 providers ready . 38 models/);
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1);
        expect(view.getByRole("button", { name: "Choose models from Robinson's PC" })).toBeTruthy();
        await page.screenshot({
          path: `../../../../../../../output/owner-account-remote-models-20261012/owner-accounts-${theme}-${width}.png`,
        });
        cleanup();
      }
    });

    test(`shows the original provider failure in ${theme} at desktop and compact widths`, async () => {
      const message =
        "Fable 5.1 requires usage credits. Switch to another model, or manage usage credits at claude.ai/settings/usage, to continue.";
      for (const width of [1280, 390]) {
        setVisualTheme(theme);
        await page.viewport(width, 844);
        useRemoteModelFailures.getState().report(workstation, "REMOTE_MODEL_FAILED", {
          message,
          diagnostic: "rate_limit\nRequest ID: req_example",
        });
        const view = renderSection();
        const error = await view.findByText(`Robinson's PC: ${message}`);
        expect(error.getBoundingClientRect().width).toBeLessThanOrEqual(width);
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1);
        await page.screenshot({
          path: `../../../../../../../output/remote-model-diagnosis-20261005/provider-error-${theme}-${width}.png`,
        });
        cleanup();
      }
    });

    test(`stays readable in ${theme} at desktop and compact widths`, async () => {
      for (const [width, height] of [
        [1280, 800],
        [390, 844],
        [320, 740],
      ]) {
        setVisualTheme(theme);
        await page.viewport(width, height);
        const view = renderSection();
        await expect.poll(() => document.documentElement.scrollWidth <= width + 1).toBe(true);

        // A card per computer, each with its own state.
        await view.findByText("Robinson's PC");
        expect(view.getByText("Studio Mac mini")).toBeTruthy();
        expect(view.getByText(/2 providers ready . 37 models/)).toBeTruthy();
        expect(view.getByText("In use on this computer (3)")).toBeTruthy();
        const miniCard = view.container.querySelector(
          '[data-testid="remote-model-source-studio-mini"]',
        );
        expect(miniCard?.textContent).toContain("Reconnect this computer to see its models");
        expect(miniCard?.textContent).toContain("Chosen models (2)");
        expect(miniCard?.textContent).toContain("mini-claude-model-1");
        expect(miniCard?.textContent).toContain("mini-claude-model-2");

        // Every piece of text clears the WCAG AA body threshold against the
        // surface it actually sits on, in the theme under test.
        const pageSurface = backgroundOf(view.container.firstElementChild);
        for (const text of [
          "Models across computers",
          "Use models from other computers",
          "Share this computer's models",
          "In use on this computer (3)",
          "Robinson's PC",
        ]) {
          expect({
            text,
            clearsBodyText: contrastRatio(textColor(view.container, text), pageSurface) >= 4.5,
          }).toEqual({ text, clearsBodyText: true });
        }
        // The status word is small text, so it needs the same threshold against
        // the card it sits in.
        const card = backgroundOf(
          view.container.querySelector('[data-testid="remote-model-source-studio-mini"]'),
        );
        expect(contrastRatio(textColor(view.container, "Offline"), card)).toBeGreaterThanOrEqual(
          4.5,
        );

        // The removal glyph is painted with the muted foreground token of the
        // theme under test, never a hard black, and it is a touch target when compact (32pt md
        // control on a pointer desktop).
        const tokens = theme === "dark" ? darkTheme : lightTheme;
        const remove = view.container.querySelector<SVGSVGElement>(
          '[data-testid^="remote-model-in-use-remove-"] svg',
        );
        expect(remove?.getAttribute("stroke")).toBe(tokens.colors.foregroundMuted);
        const removeButton = view.container.querySelector<HTMLElement>(
          '[data-testid^="remote-model-in-use-remove-"]',
        );
        expect(removeButton!.getBoundingClientRect().height).toBeGreaterThanOrEqual(
          width <= 600 ? 44 : 32,
        );
        // The quiet ready check announces itself rather than only being drawn.
        expect(view.getByLabelText("Ready")).toBeTruthy();

        await page.screenshot({
          path: `${OUTPUT}/A-models-across-computers-${theme}-${width}.png`,
          element: view.container.firstElementChild as HTMLElement,
        });
        await scrollToBottom();
        await page.screenshot({
          path: `${OUTPUT}/A-models-across-computers-${theme}-${width}-lower.png`,
        });
        window.scrollTo(0, 0);
        await expect
          .poll(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
          .toBe(true);
        cleanup();
      }
    });

    test(`keeps the ${theme} details open without clipping its reason groups`, async () => {
      setVisualTheme(theme);
      await page.viewport(1280, 800);
      const view = renderSection();
      await view.findByText("Robinson's PC");
      const toggle = view.container.querySelector<HTMLElement>(
        '[data-testid="remote-model-details-workstation-toggle"]',
      );
      await act(async () => {
        toggle?.click();
      });
      await waitFor(() =>
        expect(
          view.container.querySelector('[data-testid="remote-model-detail-blocked-workstation"]'),
        ).toBeTruthy(),
      );
      expect(view.getByText(/Codex . use a local account in Connections/)).toBeTruthy();
      expect(
        view.getByText(/Copilot, Kimi, Amble AI . not supported for sharing yet/),
      ).toBeTruthy();
      expect(view.getByText("Turned off on Robinson's PC")).toBeTruthy();
      expect(view.getByText("Pi, Oh My Pi")).toBeTruthy();
      expect(view.getByText("Find local models on Robinson's PC")).toBeTruthy();
      await page.screenshot({
        path: `${OUTPUT}/A-models-details-open-${theme}-1280.png`,
        element: view.container.firstElementChild as HTMLElement,
      });
      await scrollToBottom();
      await page.screenshot({ path: `${OUTPUT}/A-models-details-open-${theme}-1280-lower.png` });
      window.scrollTo(0, 0);
    });

    test(`keeps the ${theme} sharing policy readable in its own group`, async () => {
      setVisualTheme(theme);
      await page.viewport(1280, 800);
      const view = renderSection();
      await view.findByText("Let other computers use models on this computer");
      // The Developer role is retired: there is no radio choice, and a saved Developer policy
      // reads as Full Access only.
      expect(view.queryByText("Who can use them")).toBeNull();
      expect(
        view.container.querySelector('[data-testid="host-remote-access-role-models"]'),
      ).toBeNull();
      expect(view.queryByText("Developer access is on.")).toBeNull();
      expect(view.queryByText("Switch to Full Access")).toBeNull();
      await page.screenshot({
        path: `${OUTPUT}/A-sharing-policy-${theme}-1280.png`,
        element: view.container.firstElementChild as HTMLElement,
      });
      await scrollToBottom();
      await page.screenshot({ path: `${OUTPUT}/A-sharing-policy-${theme}-1280-lower.png` });
      window.scrollTo(0, 0);
    });
    test(`keeps an older computer's lending history readable in ${theme} at all widths`, async () => {
      fixture.state.olderHostLending = true;
      for (const [width, height] of [
        [1280, 800],
        [390, 844],
        [320, 740],
      ]) {
        setVisualTheme(theme);
        await page.viewport(width, height);
        const view = renderSection();
        await view.findByText("In use now");
        await act(async () => {
          view.getByTestId("lending-history-toggle").click();
        });
        // Activity and history only: the grant and limit controls are retired.
        expect(view.queryByTestId("lending-grant")).toBeNull();
        expect(view.queryByTestId("lending-limits-toggle")).toBeNull();
        expect(await view.findByText(/42 input tokens/)).toBeTruthy();
        await expect.poll(() => document.documentElement.scrollWidth <= width + 1).toBe(true);
        await scrollToBottom();
        await page.screenshot({ path: `${OUTPUT}/A-lending-expanded-${theme}-${width}.png` });
        cleanup();
        window.scrollTo(0, 0);
      }
    });

    for (const scenario of [
      "owner-offline",
      "online-empty",
      "no-paired",
      "developer-only",
      "lender",
    ] as const) {
      test(`shows ${scenario} in ${theme} at all widths`, async () => {
        fixture.state.scenario = scenario;
        fixture.state.olderHostLending = scenario === "lender";
        for (const [width, height] of [
          [1280, 800],
          [390, 844],
          [320, 740],
        ]) {
          setVisualTheme(theme);
          await page.viewport(width, height);
          const view = renderSection(true);
          await view.findByText("Models across computers");
          if (scenario === "no-paired") {
            expect(view.getByText(/No other computers paired/)).toBeTruthy();
          } else if (scenario === "online-empty") {
            const card = view.getByTestId("remote-model-source-workstation");
            await waitFor(() => expect(card.textContent).toContain("Nothing to share"));
          } else {
            const card = view.getByTestId("remote-model-source-studio-mini");
            expect(card.textContent).toContain("Chosen models (2)");
          }
          if (scenario === "developer-only") {
            expect(view.queryByTestId("model-lending-section")).toBeNull();
            expect(
              view.getByText(
                "Only people with Full Access on this computer can change remote access.",
              ),
            ).toBeTruthy();
          }
          if (scenario === "lender") {
            await view.findByText("In use now");
            await act(async () => {
              view.getByTestId("lending-history-toggle").click();
            });
            expect(view.queryByTestId("lending-grant")).toBeNull();
          } else {
            expect(view.queryByTestId("model-lending-section")).toBeNull();
          }
          const captureViewport = view.getByTestId("models-capture-viewport");
          // The production switch renders its thumb inside the track.
          expect(
            view.getByTestId("host-remote-access-enabled-models").querySelector("div"),
          ).not.toBeNull();
          await expect.poll(() => document.documentElement.scrollWidth <= width + 1).toBe(true);
          expect(captureViewport.scrollWidth).toBeLessThanOrEqual(captureViewport.clientWidth + 1);
          await page.screenshot({
            path: `${OUTPUT}/C-${scenario}-${theme}-${width}-top.png`,
            element: captureViewport,
          });
          const sharing = view.getByTestId("host-remote-access-models");
          captureViewport.scrollTop +=
            sharing.getBoundingClientRect().top - captureViewport.getBoundingClientRect().top - 24;
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          await page.screenshot({
            path: `${OUTPUT}/C-${scenario}-${theme}-${width}-middle.png`,
            element: captureViewport,
          });
          if (scenario === "lender") {
            const activity = view.getByTestId("model-lending-section");
            captureViewport.scrollTop +=
              activity.getBoundingClientRect().top -
              captureViewport.getBoundingClientRect().top -
              24;
            await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
            await page.screenshot({
              path: `${OUTPUT}/C-${scenario}-${theme}-${width}-activity.png`,
              element: captureViewport,
            });
          }
          captureViewport.scrollTop = captureViewport.scrollHeight;
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          await page.screenshot({
            path: `${OUTPUT}/C-${scenario}-${theme}-${width}-lower.png`,
            element: captureViewport,
          });
          cleanup();
          window.scrollTo(0, 0);
        }
      });
    }
  }
});
