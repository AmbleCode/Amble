import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { OrchestrateSheetProps } from "./orchestrate-sheet";
import { OrchestrateSheet, OrchestrateSheetBody } from "./orchestrate-sheet";
import { setOrchestrateMode } from "./mode-selection";
import type { OrchestrateLocalRun } from "./types";
import { AttachmentPill, AttachmentThumbnail } from "@/components/attachment-pill";
import { persistAttachmentFromDataUrl, deleteAttachments } from "@/attachments/service";

// Keep the real sheet, mode picker, local panel, mode store and footer contract.
// Only the host boundary is deterministic, so an unavailable computer or a busy
// agent is reproducible instead of timing-dependent.
const fixture = vi.hoisted(() => ({
  hosts: [
    { serverId: "primary", label: "MacBook Air", hostname: null, platform: "darwin" },
    { serverId: "worker", label: "Robinson's PC", hostname: null, platform: "win32" },
  ],
  savedSubAgents: [{ provider: "codex", model: "gpt-5.4" }],
  config: {
    orchestration: { enabled: true, subAgents: [{ provider: "codex", model: "gpt-5.4" }] },
  } as Record<string, unknown>,
  patchConfig: vi.fn(async () => fixture.config),
  providerEntries: [
    {
      provider: "codex",
      status: "ready",
      enabled: true,
      models: [
        { provider: "codex", id: "gpt-5.4", label: "GPT-5.4" },
        { provider: "codex", id: "gpt-5.4-mini", label: "GPT-5.4 mini" },
      ],
    },
    // The chat's own provider, so the main agent can be named the way the
    // catalog names it rather than by its id.
    {
      provider: "claude",
      label: "Claude",
      status: "ready",
      enabled: true,
      models: [{ provider: "claude", id: "opus", label: "Opus 4.7" }],
    },
  ],
  agents: new Map<string, { provider: string; model: string }>([
    ["agent-a", { provider: "claude", model: "opus" }],
  ]),
  statuses: new Map<string, string>([
    ["primary", "online"],
    ["worker", "online"],
  ]),
  agentRunning: false,
  selectorFails: false,
  captureClientError: vi.fn(),
  isCompact: false,
}));

vi.mock("@/features/diagnostics/client-errors", () => ({
  captureClientError: fixture.captureClientError,
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => fixture.hosts,
  useHostRuntimeConnectionStatuses: () => fixture.statuses,
  getHostRuntimeStore: () => ({
    getClient: () => null,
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
  useProvidersSnapshot: () => ({
    entries: fixture.providerEntries,
    isLoading: false,
    isFetching: false,
    isRefreshing: false,
    refetchIfStale: vi.fn(),
    refresh: vi.fn(async () => {}),
  }),
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({ sessions: { primary: { agents: fixture.agents } } }),
  selectAgentTurnPresentation: () => ({ isActive: fixture.agentRunning, isCancelling: false }),
}));
vi.mock("@/components/combined-model-selector", async () => {
  const { createElement } = await import("react");
  return {
    CombinedModelSelector: ({
      onSelect,
    }: {
      onSelect: (provider: string, model: string) => void;
    }) => {
      if (fixture.selectorFails) throw new Error("private diagnostic details");
      return createElement(
        "button",
        {
          type: "button",
          "data-testid": "add-helper-model",
          onClick: () => onSelect("codex", "gpt-5.4-mini"),
        },
        "Add model",
      );
    },
  };
});
// Modes 2 and 3 are owned by the cross-host and remote-models features and have
// their own suites. These stubs still render through `renderFooter`, so this
// file proves the shared footer contract reaches every panel.
vi.mock("@/features/cross-host/cross-host-orchestration", async () => {
  const { createElement } = await import("react");
  return {
    CrossHostRunPanel: (props: {
      task: string;
      attachmentsUnsupportedReason?: string | null;
      renderFooter: (footer: unknown) => React.ReactElement;
    }) =>
      createElement(
        "section",
        { "data-testid": "cross-host-run-panel" },
        createElement("output", { "data-testid": "cross-host-panel-task" }, props.task),
        createElement(
          "output",
          { "data-testid": "cross-host-run-panel-attachments-reason" },
          props.attachmentsUnsupportedReason ?? "",
        ),
        props.renderFooter({
          primaryLabel: "crossHostTask.plan",
          onPrimary: () => {},
          primaryDisabled: false,
          disabledReason: null,
          busy: false,
        }),
      ),
  };
});
vi.mock("@/features/models/remote-models", async () => {
  const { createElement } = await import("react");
  return {
    RemoteAgentPanel: (props: {
      attachmentsUnsupportedReason?: string | null;
      renderFooter: (footer: unknown) => React.ReactElement;
    }) =>
      createElement(
        "section",
        { "data-testid": "remote-agent-panel" },
        createElement(
          "output",
          { "data-testid": "remote-agent-panel-attachments-reason" },
          props.attachmentsUnsupportedReason ?? "",
        ),
        props.renderFooter({
          primaryLabel: "remoteAgent.start",
          onPrimary: () => {},
          primaryDisabled: false,
          disabledReason: null,
          busy: false,
        }),
      ),
  };
});
vi.mock("@/utils/navigate-to-agent", () => ({ navigateToAgent: vi.fn() }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("@/constants/layout", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/constants/layout")>();
  return { ...actual, useIsCompactFormFactor: () => fixture.isCompact };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  return {
    useUnistyles: () => ({ theme: darkTheme, rt: {} }),
    StyleSheet: {
      ...NativeStyleSheet,
      create: (styles: object | ((theme: typeof darkTheme) => object)) =>
        typeof styles === "function" ? styles(darkTheme) : styles,
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: typeof darkTheme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: typeof darkTheme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(darkTheme),
          ...uniProps?.(darkTheme),
        });
      },
  };
});
vi.mock("react-native-reanimated", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-native-reanimated")>();
  const { View } = await import("react-native");
  return {
    ...actual,
    default: { ...actual.default, View },
    useAnimatedStyle: (style: () => object) => style(),
    useDerivedValue: (value: () => unknown) => ({ value: value() }),
    withTiming: (value: unknown) => value,
  };
});

let container: HTMLDivElement;
let root: Root;
const onClose = vi.fn();
const starts: OrchestrateLocalRun[] = [];
const recordStart = (run: OrchestrateLocalRun) => starts.push(run);

async function openSheet(props: Partial<OrchestrateSheetProps> = {}) {
  await act(async () => root.render(null));
  await act(async () =>
    root.render(
      <OrchestrateSheet
        primaryServerId="primary"
        agentId="agent-a"
        workspaceId="primary-first"
        initialTask="Split the migration"
        onClose={onClose}
        onStartLocalRun={recordStart}
        {...props}
      />,
    ),
  );
}

/**
 * The same body without the sheet's platform presentation, so its layout can be
 * measured at a width. The app's browser harness renders the compact bottom
 * sheet as nothing (`test-stubs/gorhom-bottom-sheet.ts`), so the narrow check
 * has to target the content the sheet wraps.
 */
async function openBody(props: Partial<OrchestrateSheetProps> = {}) {
  await act(async () => root.render(null));
  await act(async () =>
    root.render(
      <OrchestrateSheetBody
        primaryServerId="primary"
        agentId="agent-a"
        workspaceId="primary-first"
        initialTask="Split the migration"
        onClose={onClose}
        onStartLocalRun={recordStart}
        {...props}
      />,
    ),
  );
}

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  starts.length = 0;
  fixture.agentRunning = false;
  fixture.selectorFails = false;
  fixture.isCompact = false;
  fixture.config = {
    orchestration: { enabled: true, subAgents: [{ provider: "codex", model: "gpt-5.4" }] },
  };
  await page.viewport(1024, 1000);
  container = document.createElement("div");
  document.body.append(container);
  root = createRegistriesRoot(container);
  await act(async () => setOrchestrateMode("local"));
  await openSheet();
});

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  vi.unstubAllGlobals();
});

test.each([1024, 390])(
  "native goals at %ipx retain saved helpers and refuse a discarded per-run choice",
  async (width) => {
    fixture.isCompact = width === 390;
    await page.viewport(width, 1000);
    await openBody({ initialTask: "/goal Ship the app" });
    await expect.element(page.getByTestId("orchestrate-primary")).toBeEnabled();
    await act(async () => page.getByTestId("add-helper-model").click());
    await expect.element(page.getByTestId("orchestrate-primary")).toBeDisabled();
    await expect
      .element(page.getByTestId("orchestrate-footer-disabled-reason"))
      .toHaveTextContent("orchestrate.local.nativeCommandHelpers");
    await act(async () => {
      page
        .getByTestId("orchestrate-primary")
        .element()
        .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(starts).toEqual([]);
    await expect
      .element(page.getByTestId("orchestrate-local-helper-codex-gpt-5.4-mini"))
      .toBeVisible();
    await act(async () =>
      page.getByTestId("orchestrate-local-remove-helper-codex-gpt-5.4-mini").click(),
    );
    await expect.element(page.getByTestId("orchestrate-primary")).toBeEnabled();
    await page.getByTestId("orchestrate-primary").click();
    expect(starts).toEqual([{ task: "/goal Ship the app", helperModels: null }]);
    expect(fixture.patchConfig).not.toHaveBeenCalled();
  },
);

test("mode 1 shows the chat's own agent, the saved helper models and one primary action", async () => {
  await expect
    .element(page.getByTestId("orchestrate-local-main-agent"))
    .toHaveTextContent("orchestrate.local.mainAgentLabel");
  // The main agent is named from the catalog: label, then provider — not the id.
  await expect
    .element(page.getByTestId("orchestrate-local-main-agent"))
    .toHaveTextContent("Opus 4.7 · Claude");
  await expect
    .element(page.getByTestId("orchestrate-local-helper-codex-gpt-5.4"))
    .toHaveTextContent("GPT-5.4");
  await expect
    .element(page.getByTestId("orchestrate-task-input"))
    .toHaveValue("Split the migration");
  await expect
    .element(page.getByTestId("orchestrate-primary"))
    .toHaveTextContent("orchestrate.local.startHelpers");
  expect(starts).toEqual([]);
});

test("a selector render error stays in the dismissible dialog and reopening recovers", async () => {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    fixture.selectorFails = true;
    await act(async () =>
      root.render(
        <>
          <textarea data-testid="chat-draft" defaultValue="Keep this unfinished request" />
          <OrchestrateSheet
            primaryServerId="primary"
            agentId="agent-a"
            initialTask="Split up tasks with these models as your helpers."
            onClose={onClose}
            onStartLocalRun={recordStart}
          />
        </>,
      ),
    );
    await expect.element(page.getByTestId("orchestrate-render-error")).toBeVisible();
    await expect
      .element(page.getByTestId("chat-draft"))
      .toHaveValue("Keep this unfinished request");
    expect(document.body.textContent).not.toContain("private diagnostic details");
    expect(fixture.captureClientError).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "render",
        code: "CLIENT_ORCHESTRATE_RENDER_FAILED",
        hostServerId: "primary",
        error: expect.any(Error),
      }),
    );
    expect(starts).toEqual([]);
    expect(fixture.patchConfig).not.toHaveBeenCalled();
    await page.getByTestId("orchestrate-error-close").click();
    expect(onClose).toHaveBeenCalledOnce();
    fixture.selectorFails = false;
    await openSheet();
    await expect.element(page.getByTestId("orchestrate-local-panel")).toBeVisible();
    expect(page.getByTestId("orchestrate-render-error").query()).toBeNull();
  } finally {
    fixture.selectorFails = false;
    consoleError.mockRestore();
  }
});

test("Start helpers hands the seeded task to the composer once and sends no hint for saved defaults", async () => {
  await page.getByTestId("orchestrate-primary").click();
  expect(starts).toEqual([{ task: "Split the migration", helperModels: null }]);
});

test("a per-run helper change reaches the composer as explicit refs and offers Save as default", async () => {
  await page.getByTestId("add-helper-model").click();
  await expect
    .element(page.getByTestId("orchestrate-local-helper-codex-gpt-5.4-mini"))
    .toBeInTheDocument();
  await expect
    .element(page.getByTestId("orchestrate-local-save-default"))
    .toHaveTextContent("orchestrate.saveAsDefault");
  await page.getByTestId("orchestrate-primary").click();
  expect(starts).toEqual([
    {
      task: "Split the migration",
      helperModels: [
        { provider: "codex", model: "gpt-5.4" },
        { provider: "codex", model: "gpt-5.4-mini" },
      ],
    },
  ]);
  expect(fixture.patchConfig).not.toHaveBeenCalled();
});

test("Save as default patches the host config and is absent until a run edit exists", async () => {
  expect(page.getByTestId("orchestrate-local-save-default").query()).toBeNull();
  await page.getByTestId("add-helper-model").click();
  await page.getByTestId("orchestrate-local-save-default").click();
  expect(fixture.patchConfig).toHaveBeenCalledWith({
    orchestration: {
      subAgents: [
        { provider: "codex", model: "gpt-5.4" },
        { provider: "codex", model: "gpt-5.4-mini" },
      ],
    },
  });
});

test("an empty task names the first unmet requirement instead of an unexplained disabled button", async () => {
  await openSheet({ initialTask: "   " });
  await expect.element(page.getByTestId("orchestrate-primary")).toBeDisabled();
  await expect
    .element(page.getByTestId("orchestrate-footer-disabled-reason"))
    .toHaveTextContent("orchestrate.local.taskRequired");
  // A disabled control ignores the press; dispatch it directly, because a locator
  // click would only prove Playwright refuses to click a disabled button.
  await act(async () => {
    page
      .getByTestId("orchestrate-primary")
      .element()
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  expect(starts).toEqual([]);
});

test("a busy agent blocks the run and says so", async () => {
  fixture.agentRunning = true;
  await openSheet();
  await expect.element(page.getByTestId("orchestrate-primary")).toBeDisabled();
  await expect
    .element(page.getByTestId("orchestrate-footer-disabled-reason"))
    .toHaveTextContent("orchestrate.local.agentBusy");
});

test("a run with no saved helper models is still runnable and explains the fallback", async () => {
  fixture.config = { orchestration: { enabled: true, subAgents: [] } };
  await openSheet();
  await expect
    .element(page.getByTestId("orchestrate-local-no-helpers"))
    .toHaveTextContent("orchestrate.local.noHelperModels");
  await expect.element(page.getByTestId("orchestrate-primary")).toBeEnabled();
  await page.getByTestId("orchestrate-primary").click();
  expect(starts).toEqual([{ task: "Split the migration", helperModels: null }]);
});

test("a chat with attachments says so, and mode 1 still runs", async () => {
  await openSheet({ attachmentCount: 2 });
  await expect
    .element(page.getByTestId("orchestrate-attachment-summary"))
    .toHaveTextContent("orchestrate.attachmentsTravel");
  await expect.element(page.getByTestId("orchestrate-primary")).toBeEnabled();
  await page.getByTestId("orchestrate-primary").click();
  // The panel was untouched, so the run matches the host's saved defaults and
  // spends no prompt text on explicit refs.
  expect(starts).toEqual([{ task: "Split the migration", helperModels: null }]);
});

test("a chat with no attachments says nothing about attachments", async () => {
  await openSheet({ attachmentCount: 0 });
  expect(page.getByTestId("orchestrate-attachment-summary").query()).toBeNull();
});

test.each([
  { mode: "cross-host" as const, panel: "cross-host-run-panel" },
  { mode: "remote-agent" as const, panel: "remote-agent-panel" },
])("mode $mode tells the panel it cannot carry the chat's attachments", async ({ mode, panel }) => {
  await openSheet({ attachmentCount: 3 });
  await page.getByTestId(`orchestrate-mode-${mode}`).click();
  await expect
    .element(page.getByTestId("orchestrate-attachment-summary"))
    .toHaveTextContent("orchestrate.attachmentsStayInChat");
  await expect
    .element(page.getByTestId(`${panel}-attachments-reason`))
    .toHaveTextContent("orchestrate.attachmentsUnsupported");
});

test("mode 1 reports no attachment block, because it sends them", async () => {
  await openSheet({ attachmentCount: 1 });
  await expect.element(page.getByTestId("orchestrate-local-panel")).toBeInTheDocument();
  expect(page.getByTestId("orchestrate-footer-disabled-reason").query()).toBeNull();
});

test("two presses in one tick start a single run", async () => {
  const primary = page.getByTestId("orchestrate-primary").element();
  await act(async () => {
    primary.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    primary.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  expect(starts).toHaveLength(1);
});

test("the task survives switching modes and coming back", async () => {
  await page.getByTestId("orchestrate-task-input").fill("Edited in the sheet");
  await page.getByTestId("orchestrate-mode-cross-host").click();
  await expect
    .element(page.getByTestId("orchestrate-task-input"))
    .toHaveValue("Edited in the sheet");
  await page.getByTestId("orchestrate-mode-local").click();
  await expect
    .element(page.getByTestId("orchestrate-task-input"))
    .toHaveValue("Edited in the sheet");
});

test("Across computers is offered but flagged when no other computer is paired", async () => {
  fixture.hosts = [
    { serverId: "primary", label: "MacBook Air", hostname: null, platform: "darwin" },
  ];
  await openSheet();
  await expect
    .element(page.getByTestId("orchestrate-mode-cross-host"))
    .toHaveTextContent("orchestrate.mode.crossHost.unavailableNoComputer");
  // The row stays selectable: the recovery belongs in the panel that performs it.
  await page.getByTestId("orchestrate-mode-cross-host").click();
  await expect.element(page.getByTestId("cross-host-run-panel")).toBeInTheDocument();
  fixture.hosts = [
    { serverId: "primary", label: "MacBook Air", hostname: null, platform: "darwin" },
    { serverId: "worker", label: "Robinson's PC", hostname: null, platform: "win32" },
  ];
});

test("the chosen mode is marked by a check and aria-checked, not only by colour", async () => {
  expect(region("orchestrate-mode-local").getAttribute("aria-checked")).toBe("true");
  expect(region("orchestrate-mode-cross-host").getAttribute("aria-checked")).toBe("false");
  await expect.element(page.getByTestId("orchestrate-mode-check")).toBeInTheDocument();
  await page.getByTestId("orchestrate-mode-cross-host").click();
  expect(region("orchestrate-mode-local").getAttribute("aria-checked")).toBe("false");
  expect(region("orchestrate-mode-cross-host").getAttribute("aria-checked")).toBe("true");
});

test("compact widths collapse the chosen mode to a one-line summary and expand on Change", async () => {
  fixture.isCompact = true;
  await openBody();
  await expect.element(page.getByTestId("orchestrate-mode-picker")).toBeInTheDocument();
  await page.getByTestId("orchestrate-mode-cross-host").click();
  await expect.element(page.getByTestId("orchestrate-mode-picker-change")).toBeInTheDocument();
  // The whole group gives its space back: only the summary line remains.
  expect(page.getByTestId("orchestrate-mode-local").query()).toBeNull();
  await page.getByTestId("orchestrate-mode-picker-change").click();
  await expect.element(page.getByTestId("orchestrate-mode-picker")).toBeInTheDocument();
  fixture.isCompact = false;
});

/**
 * Clipping is measured, not eyeballed: a region that overflows its own width
 * horizontally, or whose content is cut off vertically, fails here. 390 is an
 * iPhone width; 1280 is a desktop window.
 */
const REGIONS = [
  "orchestrate-mode-picker",
  "orchestrate-task-input",
  "orchestrate-footer",
] as const;

function region(id: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  if (!element) throw new Error(`missing region ${id}`);
  return element;
}

async function expectNoClipping(width: number) {
  await page.viewport(width, 900);
  await openBody();
  for (const id of REGIONS) {
    const element = region(id);
    const rect = element.getBoundingClientRect();
    expect(element.scrollWidth, `${id} overflows horizontally at ${width}px`).toBeLessThanOrEqual(
      element.clientWidth + 1,
    );
    expect(
      element.scrollHeight,
      `${id} clips its content vertically at ${width}px`,
    ).toBeLessThanOrEqual(element.clientHeight + 1);
    expect(rect.right, `${id} extends past the viewport at ${width}px`).toBeLessThanOrEqual(width);
    expect(rect.left, `${id} starts before the viewport at ${width}px`).toBeGreaterThanOrEqual(0);
  }
}

test("the mode picker, task field and footer do not clip at 390px", async () => {
  await expectNoClipping(390);
});

test("the mode picker, task field and footer do not clip at 1280px", async () => {
  await expectNoClipping(1280);
});

test("every mode row keeps its title and stays a touch target at 390px", async () => {
  fixture.isCompact = true;
  await page.viewport(390, 900);
  await openBody();
  for (const id of ["local", "cross-host", "remote-agent"]) {
    const row = region(`orchestrate-mode-${id}`);
    const rect = row.getBoundingClientRect();
    expect(rect.height, `${id} row is under 44pt at 390px`).toBeGreaterThanOrEqual(44);
    expect(row.scrollWidth, `${id} row overflows at 390px`).toBeLessThanOrEqual(
      row.clientWidth + 1,
    );
    expect(row.textContent?.trim().length ?? 0, `${id} row lost its text`).toBeGreaterThan(0);
    expect(rect.right, `${id} row extends past 390px`).toBeLessThanOrEqual(390);
  }
  fixture.isCompact = false;
});

test("Cancel closes the whole sheet without starting a run", async () => {
  await page.getByTestId("orchestrate-cancel").click();
  expect(onClose).toHaveBeenCalled();
  expect(starts).toEqual([]);
});

test.each([390, 1280])(
  "draft image thumbnails remain visible across modes at %ipx",
  async (width) => {
    await page.viewport(width, 900);
    const metadata = await persistAttachmentFromDataUrl({
      dataUrl:
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=",
      mimeType: "image/png",
      fileName: "draft-screenshot.png",
    });
    const open = vi.fn();
    const remove = vi.fn();
    try {
      await openBody({
        initialTask: "Match this screenshot",
        attachmentCount: 1,
        attachmentContent: (
          <AttachmentPill
            onOpen={open}
            onRemove={remove}
            openAccessibilityLabel="Open draft screenshot"
            removeAccessibilityLabel="Remove draft screenshot"
          >
            <AttachmentThumbnail metadata={metadata} />
          </AttachmentPill>
        ),
      });
      await expect
        .element(page.getByTestId("orchestrate-task-input"))
        .toHaveValue("Match this screenshot");
      const tray = page.getByTestId("orchestrate-attachments");
      await expect.element(tray).toBeVisible();
      await vi.waitFor(() => {
        const image = tray.element().querySelector("img");
        expect(image?.complete).toBe(true);
        expect(image?.naturalWidth).toBeGreaterThan(0);
      });
      await page.screenshot({
        path: `../../../../../output/orchestrate-draft-attachments-${width}.png`,
      });
      await page.getByRole("button", { name: "Open draft screenshot", exact: true }).click();
      expect(open).toHaveBeenCalledOnce();
      await page.getByTestId("orchestrate-mode-cross-host").click();
      await expect.element(tray).toBeVisible();
      await page.getByTestId("orchestrate-mode-local").click();
      await expect.element(tray).toBeVisible();
      await page.getByRole("button", { name: "Remove draft screenshot", exact: true }).click();
      expect(remove).toHaveBeenCalledOnce();
      await page.getByTestId("orchestrate-primary").click();
      expect(starts).toEqual([{ task: "Match this screenshot", helperModels: null }]);
    } finally {
      await act(async () => root.render(null));
      await deleteAttachments([metadata]);
    }
  },
);
