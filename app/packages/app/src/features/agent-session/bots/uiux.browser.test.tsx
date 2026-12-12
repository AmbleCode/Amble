import { composerHostEdges } from "./testing/real-composer-edges";
import { ToastProvider } from "@/contexts/toast-context";
import { i18n } from "@/i18n/i18next";
import { validBotsSource } from "./composer-source";
import { BotsStartComposer } from "./start-composer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AddHostProvider } from "@/hosts/add-host";
import { CommandCenterProvider } from "@/command-center/provider";
import { KeyboardActionDispatcherProvider } from "@/keyboard/keyboard-action-dispatcher-context";
import { KeyboardShiftProvider } from "@/keyboard/shift";
import { useDraftStore } from "@/stores/draft-store";
import { createAgentPreferencesService } from "@/create-agent-preferences/service";
import { buildNewWorkspaceDraftKey } from "@/stores/draft-keys";
/* eslint-disable react-perf/jsx-no-new-object-as-prop, react-perf/jsx-no-new-function-as-prop -- Synthetic integration fixtures exercise selection and contribution changes. */
import {
  ChordsExtensionEnvironment,
  ChordsContributionRegistry,
  ChordsTheme,
} from "./extensions/index";
import { BotsSettingsContent } from "./bot-settings";
import { PageDocument, SpaceLibrary } from "./space-workspace";
import type { DotsAccess } from "./access-policy";
import React, {
  act,
  useState,
  useSyncExternalStore,
  useCallback,
  type ComponentProps,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { DotsWorkspace } from "./workspace";
import { Specialists, type DotsWorkspaceActions } from "./dot-home";
import { createDotsRepository } from "./repository";
import { emptyDotsData, type DotChat, type DotsData } from "./model";
import { botsRestoreKey } from "./startup-view";
import { useBotsRestoring } from "./use-bot-restoring";

const appearance = vi.hoisted(() => ({ mode: "light" }));
const OUT = "../../../../../../../output/chords-uiux-20261105";
const longName =
  "Research and planning for the international launch and all future product updates";
function noop() {}
const noConversations: Readonly<Record<string, unknown>> = {};

function BotsUiFrameOuter({
  queryClient,
  children,
}: {
  queryClient: QueryClient;
  children: ReactNode;
}) {
  return (
    <QueryClientProvider client={queryClient}>
      <AddHostProvider>
        <CommandCenterProvider>
          <KeyboardActionDispatcherProvider>
            <KeyboardShiftProvider>{children}</KeyboardShiftProvider>
          </KeyboardActionDispatcherProvider>
        </CommandCenterProvider>
      </AddHostProvider>
    </QueryClientProvider>
  );
}

function BotsUiFrameInner({
  access,
  registry,
  children,
}: {
  access: DotsAccess;
  registry: ComponentProps<typeof ChordsExtensionEnvironment>["registry"];
  children: ReactNode;
}) {
  return (
    <ToastProvider>
      <ChordsExtensionEnvironment access={access} visible registry={registry}>
        <ChordsTheme
          scope={{ access, visible: true, serverId: "computer", registry, selection: {} }}
        >
          {children}
        </ChordsTheme>
      </ChordsExtensionEnvironment>
    </ToastProvider>
  );
}

async function expectCompactFooter() {
  const boxes: DOMRect[] = [];
  for (const label of ["Scheduled & activity", "Memories & research", "Bots settings"]) {
    const button = await page.getByRole("button", { name: label, exact: true }).element();
    expect(button.textContent).toBe("");
    boxes.push(button.getBoundingClientRect());
  }
  // One row of icons, each an equal touch-sized share of the width.
  for (const box of boxes) {
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.top).toBe(boxes[0]!.top);
    expect(Math.abs(box.width - boxes[0]!.width)).toBeLessThanOrEqual(1);
  }
}

async function mount(
  width: number,
  mode: string,
  /** "fresh": one Bot with no chats yet, with the screen's restore placeholder wired. */
  state: "populated" | "empty" | "unnamed" | "fresh",
  standalone: boolean | "settings" | "page" | "space" = false,
  registry?: ChordsContributionRegistry,
  access: DotsAccess = "allowed",
) {
  await i18n.changeLanguage("en");
  appearance.mode = mode;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  let stored: string | null = null;
  const repository = createDotsRepository({
    getItem: async () => stored,
    setItem: async (_key, value) => {
      stored = value;
    },
    removeItem: async () => {
      stored = null;
    },
  });
  await repository.load();
  repository.change(() => ({
    ...emptyDotsData(),
    selectedDotId: state === "unnamed" ? "unnamed" : "researcher",
    selectedPageId: registry ? "page" : null,
    selectedSpaceId: registry ? "space" : null,
    spaces: registry
      ? [{ id: "space", name: "Launch", description: "", hostBinding: { serverId: "computer" } }]
      : [],
    pages: registry
      ? [
          {
            id: "page",
            spaceId: "space",
            parentId: null,
            title: "Plan",
            content: "Original draft",
            revision: 1,
            updatedAt: 1,
          },
        ]
      : [],
    dots:
      state === "empty"
        ? []
        : [
            {
              id: "researcher",
              name: longName,
              instructions: "",
              spaceId: null,
              composerDraftId: "researcher-landing-draft",
              modelBinding: { serverId: "computer", provider: "codex", model: "gpt-6.1-sol" },
            },
            {
              id: "unnamed",
              name: "   ",
              instructions: "",
              spaceId: null,
              composerDraftId: "unnamed-landing-draft",
              modelBinding: { serverId: "computer", provider: "codex", model: "gpt-6.1-sol" },
            },
          ],
    chats:
      state === "empty" || state === "fresh"
        ? []
        : [
            {
              draftId: "c1",
              dotId: "researcher",
              pageId: null,
              title: longName,
              createdAt: 1793000000000,
              serverId: null,
              workspaceId: null,
              agentId: null,
            },
          ],
  }));
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  useDraftStore.setState({ drafts: {}, createModalDraft: null });
  composerHostEdges.dispatch.mockClear();
  const prepareChat = vi.fn<DotsWorkspaceActions["prepareChat"]>();
  const edit = vi.fn();
  function Fixture() {
    const snapshot = useSyncExternalStore(repository.subscribe, repository.getSnapshot);
    const [textRequest, setTextRequest] = useState<{
      dotId: string;
      key: string;
      text: string;
    } | null>(null);
    const consumeText = useCallback(
      (key: string) => setTextRequest((current) => (current?.key === key ? null : current)),
      [],
    );
    // As the Bots screen decides whether a saved conversation is still opening.
    const [settled, setSettled] = useState<ReadonlySet<string>>(() => new Set());
    const settle = useCallback(
      (chat: DotChat) => setSettled((current) => new Set(current).add(botsRestoreKey(chat))),
      [],
    );
    const restoring = useBotsRestoring({
      ready: snapshot.ready,
      data: snapshot.data,
      conversations: noConversations,
      settled,
      hostStatus: () => "online",
      settle,
    });
    const [actionsBase] = useState<Omit<DotsWorkspaceActions, "renderComposer">>(() => ({
      change: repository.change,
      createId: () => "created",
      confirm: async () => false,
      prepareChat,
      insertComposerText: (dotId, text) =>
        setTextRequest({ dotId, key: crypto.randomUUID(), text }),
      schedules: noop,
      knowledge: noop,
      profileHostId: registry ? "computer" : null,
      importHostSpaces: async () => undefined,
    }));
    const actions: DotsWorkspaceActions = {
      ...actionsBase,
      renderComposer: (dot, selectedPage, header, onChangeText, context) => (
        <BotsStartComposer
          key={dot.id}
          dot={dot}
          page={selectedPage}
          header={header}
          disabled={
            !dot.name.trim() ||
            snapshot.data.chats.length >= 512 ||
            !validBotsSource(snapshot.data.taskSources?.[dot.id])
          }
          available
          prepareChat={prepareChat}
          getSnapshot={repository.getSnapshot}
          change={repository.change}
          saveBot={async () => {
            await repository.flush();
          }}
          onDestination={noop}
          isCurrent={() => true}
          onChangeText={onChangeText}
          onOpenSettings={context?.openSettings}
          textRequest={textRequest?.dotId === dot.id ? textRequest : undefined}
          onTextRequestApplied={consumeText}
        />
      ),
    };
    return (
      <BotsUiFrameOuter queryClient={queryClient}>
        <BotsUiFrameInner access={access} registry={registry}>
          <ReducedMotionConfig mode={ReduceMotion.Always} />
          {standalone === "settings" && (
            <BotsSettingsContent data={snapshot.data} actions={actions} active />
          )}
          {standalone === "page" && (
            <PageDocument
              page={snapshot.data.pages[0]}
              data={snapshot.data}
              actions={actions}
              compact={width === 390}
            />
          )}
          {standalone === "space" && (
            <SpaceLibrary
              space={snapshot.data.spaces[0]}
              data={snapshot.data}
              actions={actions}
              settings={noop}
            />
          )}
          {standalone === true && (
            <Specialists data={snapshot.data} actions={actions} edit={edit} />
          )}
          {standalone === false && (
            <DotsWorkspace
              snapshot={snapshot}
              restoring={state === "fresh" && restoring}
              actions={actions}
              retry={noop}
              copyBackup={noop}
              reloadSaved={noop}
            />
          )}
        </BotsUiFrameInner>
      </BotsUiFrameOuter>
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
    repository,
    prepareChat,
    edit,
    cleanup: async () => {
      await act(async () => root.unmount());
      container.remove();
      queryClient.clear();
      vi.unstubAllGlobals();
    },
  };
}

test.each([
  [1440, "light"],
  [1440, "dark"],
  [390, "light"],
  [390, "dark"],
] as const)(
  "audit Bots at %s %s",
  async (width, mode) => {
    for (const state of ["populated", "empty", "unnamed"] as const) {
      const fixture = await mount(width, mode, state);
      try {
        if (width === 390) {
          const newBot = page
            .getByTestId("bots-overview")
            .getByRole("button", { name: "New bot", exact: true })
            .first()
            .element();
          expect(newBot.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
        }
        // Park the pointer on neutral chrome so captures do not inherit a prior row hover.
        await page.getByTestId("bot-current-title").hover();
        await page.screenshot({ path: `${OUT}/after-${state}-${width}-${mode}.png` });
        if (width === 390 && state === "empty") {
          await page.getByRole("button", { name: "Toggle Bots navigation", exact: true }).click();
          await expectCompactFooter();
        }
        if (state !== "empty") {
          await page
            .getByRole("button", {
              name: `Open bot: ${state === "unnamed" ? "Unnamed bot" : longName}`,
              exact: true,
            })
            .click();
          await expect.element(page.getByTestId("bot-conversation-landing")).toBeVisible();
          await expect
            .element(page.getByTestId("bot-current-title"))
            .toHaveTextContent(state === "unnamed" ? "Unnamed bot" : longName);
          expect(fixture.container.scrollWidth).toBeLessThanOrEqual(width);
          await expect.element(page.getByTestId("library-chat-composer")).toBeVisible();
          await expect
            .element(page.getByRole("textbox", { name: "Message agent...", exact: true }))
            .toBeVisible();
          await expect
            .element(page.getByTestId("library-chat-composer"))
            .not.toHaveTextContent("Select model");
          await page.getByTestId("bot-current-title").hover();
          await page.screenshot({ path: `${OUT}/after-landing-${state}-${width}-${mode}.png` });
          if (width === 390) {
            await page.getByRole("button", { name: "Toggle Bots navigation", exact: true }).click();
            await expect.element(page.getByTestId("bots-overview")).toBeVisible();
            await expectCompactFooter();
            await page.screenshot({
              path: `${OUT}/after-navigation-${state}-${width}-${mode}.png`,
            });
          }
        }
      } finally {
        await fixture.cleanup();
      }
    }
  },
  60000,
);
// lucide-react has no `Summary` icon, which the chat stream imports from the native package.
vi.mock("lucide-react-native", async () => ({
  ...(await import("lucide-react")),
  Summary: () => null,
}));
vi.mock("react-native-svg", async () => {
  const react = await import("react");
  const entries = [
    "Svg",
    "Path",
    "Circle",
    "G",
    "Line",
    "Rect",
    "Polyline",
    "Polygon",
    "Ellipse",
    "Defs",
    "ClipPath",
    "LinearGradient",
    "RadialGradient",
    "Stop",
  ].map((name) => {
    const tag =
      name === "ClipPath" || name.endsWith("Gradient")
        ? name[0].toLowerCase() + name.slice(1)
        : name.toLowerCase();
    const Component = ({
      children,
      testID,
      ...props
    }: React.SVGProps<SVGSVGElement> & { testID?: string }) =>
      react.createElement(tag, { ...props, "data-testid": testID }, children);
    return [name, Component];
  });
  const components = Object.fromEntries(entries);
  const XmlSvg = ({ xml, width, height }: { xml: string; width?: number; height?: number }) =>
    react.createElement("img", {
      src: `data:image/svg+xml,${encodeURIComponent(xml)}`,
      width,
      height,
      alt: "",
    });
  return { ...components, SvgXml: XmlSvg, SvgCss: XmlSvg, default: components.Svg };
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

test.each([1440, 390])(
  "unnamed landing keeps its draft and exposes naming by keyboard at %s",
  async (width) => {
    const fixture = await mount(width, "light", "unnamed", true);
    try {
      await expect
        .element(page.getByRole("heading", { name: "Unnamed bot", exact: true }))
        .toBeVisible();
      const task = page.getByRole("textbox", { name: "Message agent...", exact: true });
      await expect.element(page.getByTestId("library-chat-composer")).toBeVisible();
      await task.fill("Keep this unfinished task");
      await expect
        .element(page.getByRole("button", { name: "Send message", exact: true }))
        .toBeDisabled();
      expect(fixture.container.textContent).toContain(
        "Name this bot in settings before preparing a chat.",
      );
      const name = page.getByRole("button", { name: "Name bot", exact: true });
      ((await name.element()) as HTMLElement).focus();
      await userEvent.keyboard("{Enter}");
      expect(fixture.edit).toHaveBeenCalledExactlyOnceWith("unnamed");
      expect(fixture.repository.getSnapshot().data.tasks.unnamed).toBe("Keep this unfinished task");
      expectOnlyComposerInitialization(fixture.prepareChat);
      if (width === 390) {
        for (const label of ["Name bot", "Add source page link", "Send message"]) {
          const rect = (
            await page.getByRole("button", { name: label, exact: true }).element()
          ).getBoundingClientRect();
          // Send is the composer toolbar disc (36 on touch, control-geometry.ts); the
          // Bots-owned controls keep the 44 touch target.
          const minimum = label === "Send message" ? 36 : 44;
          expect(rect.width, label).toBeGreaterThanOrEqual(minimum);
          expect(rect.height, label).toBeGreaterThanOrEqual(minimum);
        }
        await page.getByRole("button", { name: "Add source page link", exact: true }).click();
        const remove = await page
          .getByRole("button", { name: "Remove source", exact: true })
          .element();
        expect(remove.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
        expect(remove.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
        await page.getByRole("textbox", { name: "Source page URL", exact: true }).fill("https://");
        await expect
          .element(page.getByRole("alert"))
          .toHaveTextContent("Enter a complete http or https source URL.");
        expect(fixture.repository.getSnapshot().data.taskSources?.unnamed).toBe("https://");
        expect(fixture.repository.getSnapshot().data.tasks.unnamed).toBe(
          "Keep this unfinished task",
        );
      }
    } finally {
      await fixture.cleanup();
    }
  },
);

// Exercise compact control geometry with the existing dialog presentation.
// Native Gorhom sheet mounting needs the separate device/sheet harness.
vi.mock("@/components/adaptive-modal-sheet-layout", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  presentsAsCompactSheet: () => false,
}));

const pluginOwner = { serverId: "computer", pluginId: "test" };
function registryWith() {
  return new ChordsContributionRegistry(() => undefined);
}
test.each([
  [1440, "light"],
  [1440, "dark"],
  [390, "light"],
  [390, "dark"],
] as const)(
  "wired landing quick action fills the canonical Amble draft without submitting at %s %s",
  async (width, mode) => {
    const registry = registryWith();
    registry.register(pluginOwner, {
      kind: "quick-action",
      id: "plan",
      label: "Draft a plan",
      icon: "List",
      promptDraft: "Plugin draft",
    });
    registry.register(pluginOwner, {
      kind: "quick-action",
      id: "summarize",
      label: "Summarize notes",
      icon: "List",
      promptDraft: "Summarize these notes",
    });
    registry.register(pluginOwner, {
      kind: "quick-action",
      id: "compare",
      label: "Compare options",
      icon: "List",
      promptDraft: "Compare these options",
    });
    const fixture = await mount(width, mode, "populated", false, registry);
    try {
      await page.getByRole("button", { name: `Open bot: ${longName}`, exact: true }).click();
      await page.getByRole("button", { name: "Draft a plan", exact: true }).click();
      await expect
        .element(page.getByRole("textbox", { name: "Message agent...", exact: true }))
        .toHaveValue("Plugin draft");
      expect(
        useDraftStore
          .getState()
          .getDraftInput(buildNewWorkspaceDraftKey("researcher-landing-draft"))?.text,
      ).toBe("Plugin draft");
      expect(composerHostEdges.dispatch).not.toHaveBeenCalled();
      expect(fixture.container.textContent).not.toContain("Prepare chat");
      expect(
        fixture.container.querySelector('[data-testid="chords-composer-test-double"]'),
      ).toBeNull();
      expectOnlyComposerInitialization(fixture.prepareChat);
      if (width === 390) {
        for (const label of ["Draft a plan", "Summarize notes", "Compare options"]) {
          const rect = page
            .getByRole("button", { name: label, exact: true })
            .element()
            .getBoundingClientRect();
          expect(rect.height, label).toBeGreaterThanOrEqual(44);
          expect(rect.right, label).toBeLessThanOrEqual(width);
        }
      }
      await expect
        .element(page.getByTestId("library-chat-composer"))
        .not.toHaveTextContent("Select model");
      await page.getByTestId("bot-current-title").hover();
      await page.screenshot({ path: `${OUT}/after-landing-plugin-${width}-${mode}.png` });
    } finally {
      await fixture.cleanup();
    }
  },
);
test("wired settings isolate a throwing contribution and preserve Advanced and built-ins", async () => {
  const registry = registryWith();
  registry.register(pluginOwner, {
    kind: "settings-section",
    id: "broken",
    label: "Broken",
    Component: () => {
      throw new Error("private plugin error");
    },
  });
  registry.register(pluginOwner, {
    kind: "settings-section",
    id: "healthy",
    label: "Healthy",
    Component: () => <span>Plugin settings</span>,
  });
  const fixture = await mount(1440, "light", "populated", "settings", registry);
  try {
    expect(fixture.container.textContent).toContain("Plugin settings");
    expect(fixture.container.textContent).not.toContain("private plugin error");
    await expect.element(page.getByTestId("chords-settings-advanced")).toBeVisible();
    expect(fixture.container.textContent).toContain("Capability");
  } finally {
    await fixture.cleanup();
  }
});
test.each(["page", "space"] as const)(
  "wired %s panels default to built-in and preserve edits across selection and unload",
  async (location) => {
    const registry = registryWith();
    const remove = registry.register(pluginOwner, {
      kind: "panel",
      id: "extra",
      label: "Extra panel",
      icon: "Info",
      location,
      Component: () => <span>Plugin panel content</span>,
    });
    const fixture = await mount(1440, "light", "populated", location, registry);
    try {
      expect(fixture.container.textContent).not.toContain("Plugin panel content");
      if (location === "page")
        await page.getByRole("textbox", { name: "Page title", exact: true }).fill("Retained title");
      await page.getByRole("button", { name: "Extra panel", exact: true }).click();
      expect(fixture.container.textContent).toContain("Plugin panel content");
      await page
        .getByRole("button", { name: location === "page" ? "Document" : "All pages", exact: true })
        .click();
      expect(fixture.container.textContent).not.toContain("Plugin panel content");
      if (location === "page")
        await expect
          .element(page.getByRole("textbox", { name: "Page title", exact: true }))
          .toHaveValue("Retained title");
      await act(async () => remove());
      expect(fixture.container.textContent).not.toContain("Extra panel");
    } finally {
      await fixture.cleanup();
    }
  },
);
test.each([false] as const)(
  "wired bot badges use the selected computer on the roster (landing=%s)",
  async (landing) => {
    const registry = registryWith();
    registry.register(pluginOwner, {
      kind: "badge",
      id: "badge",
      location: "overview",
      icon: "Info",
      text: "Plugin annotation",
      botId: "researcher",
    });
    const fixture = await mount(1440, "light", "populated", landing, registry);
    try {
      expect(fixture.container.textContent).toContain("Plugin annotation");
    } finally {
      await fixture.cleanup();
    }
  },
);
test.each(["viewer", "loading", "unavailable"] as const)(
  "wired slots reject %s access",
  async (access) => {
    const registry = registryWith();
    registry.register(pluginOwner, {
      kind: "settings-section",
      id: "secret",
      label: "Secret",
      Component: () => <span>Private plugin settings</span>,
    });
    const fixture = await mount(1440, "light", "populated", "settings", registry, access);
    try {
      expect(fixture.container.textContent).not.toContain("Private plugin settings");
    } finally {
      await fixture.cleanup();
    }
  },
);
test.each([false, true])(
  "an empty contribution set and another computer's contributions leave the DOM unchanged at landing=%s",
  async (landing) => {
    const registry = registryWith();
    const fixture = await mount(1440, "light", "populated", landing, registry);
    try {
      if (landing) {
        const composer = page.getByTestId("library-chat-composer");
        await expect.element(composer).not.toHaveTextContent("Select model");
        // The composer measures its shortcut hint before giving it room beside the input.
        await expect.element(composer.getByText(/to focus$/)).toHaveStyle({ opacity: "0.5" });
      }
      // Asynchronous reads (the persona's, the composer's) have finished before the DOM is kept.
      await expect
        .poll(
          async () => {
            const first = fixture.container.innerHTML;
            await new Promise((resolve) => setTimeout(resolve, 150));
            return first === fixture.container.innerHTML;
          },
          { timeout: 5000 },
        )
        .toBe(true);
      const before = fixture.container.innerHTML;
      await act(async () => {
        registry.register(
          { serverId: "other", pluginId: "other" },
          {
            kind: "badge",
            id: "foreign",
            location: "overview",
            icon: "Info",
            text: "Other computer",
          },
        );
      });
      expect(fixture.container.innerHTML).toBe(before);
    } finally {
      await fixture.cleanup();
    }
  },
);
test("wired scoped theme changes Bots text and restores it on unload", async () => {
  const registry = registryWith();
  const remove = registry.register(pluginOwner, {
    kind: "theme",
    id: "theme",
    tokens: { foreground: "#123456", "borderRadius.md": 12 },
  });
  const fixture = await mount(1440, "light", "populated", true, registry);
  try {
    const title = page.getByRole("heading", { name: longName, exact: true }).element();
    expect(getComputedStyle(title).color).toBe("rgb(18, 52, 86)");
    await act(async () => remove());
    expect(getComputedStyle(title).color).not.toBe("rgb(18, 52, 86)");
  } finally {
    await fixture.cleanup();
  }
});
test("wired web slash block inserts Markdown with undo and disappears on plugin unload", async () => {
  const registry = registryWith();
  const remove = registry.register(pluginOwner, {
    kind: "editor-block",
    id: "template",
    label: "Project template",
    icon: "FileText",
    command: "template",
    description: "Insert project notes",
    markdown: "## Plugin notes",
  });
  const fixture = await mount(1440, "light", "populated", "page", registry);
  try {
    const editor = page.getByRole("textbox", { name: "Page content", exact: true });
    await editor.click();
    await userEvent.keyboard("{Control>}{End}{/Control}{Enter}/template");
    await page.getByRole("option", { name: /Project template/ }).click();
    expect(fixture.repository.getSnapshot().data.pages[0].content).toContain("## Plugin notes");
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    expect(fixture.repository.getSnapshot().data.pages[0].content).not.toContain("## Plugin notes");
    await act(async () => remove());
    await editor.click();
    await userEvent.keyboard("{Control>}{End}{/Control}{Enter}/template");
    expect(document.body.textContent).toContain("No matching blocks");
  } finally {
    await fixture.cleanup();
  }
});

vi.mock("expo-router/react-navigation", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useIsFocused: () => true,
}));
const saving = vi.hoisted(() => ({ save: vi.fn(async () => "browser") }));
vi.mock("@/features/file-previews/device-file-save", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  saveFileToDevice: saving.save,
}));
test.each([false, true])(
  "wired page export converts only on request and guards a changed selection: %s",
  async (changeSelection) => {
    saving.save.mockClear();
    let finish!: (contents: string) => void;
    const convert = vi.fn(
      (_markdown: string, _signal: AbortSignal) =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
    );
    const registry = registryWith();
    registry.register(pluginOwner, {
      kind: "export-format",
      id: "plain",
      label: "Download plain text",
      icon: "Download",
      extension: "txt",
      mimeType: "text/plain",
      convert,
    });
    const fixture = await mount(1440, "light", "populated", "page", registry);
    try {
      expect(convert).not.toHaveBeenCalled();
      await page.getByRole("button", { name: "More page actions", exact: true }).click();
      await page.getByRole("menuitem", { name: "Download plain text", exact: true }).click();
      expect(convert).toHaveBeenCalledTimes(1);
      expect(convert.mock.calls[0][0]).toBe("Original draft");
      await expect
        .element(page.getByRole("menuitem", { name: "Download plain text", exact: true }))
        .toBeDisabled();
      if (changeSelection)
        await act(async () => {
          fixture.repository.change((data) => ({ ...data, selectedPageId: null }));
        });
      await act(async () => finish("Converted text"));
      if (changeSelection) expect(saving.save).not.toHaveBeenCalled();
      else {
        expect(saving.save).toHaveBeenCalledTimes(1);
        const args = saving.save.mock.calls[0] as unknown as [
          Uint8Array,
          string,
          { mimeType: string; maximumBytes: number; isActive(): boolean },
        ];
        expect(new TextDecoder().decode(args[0])).toBe("Converted text");
        expect(args[1]).toBe("Plan.txt");
        expect(args[2].mimeType).toBe("text/plain");
        expect(args[2].maximumBytes).toBe(400000);
      }
    } finally {
      await fixture.cleanup();
    }
  },
);

test("an oversized plugin quick action preserves the current draft and explains the limit", async () => {
  const registry = registryWith();
  registry.register(pluginOwner, {
    kind: "quick-action",
    id: "large",
    label: "Large draft",
    icon: "List",
    promptDraft: "x".repeat(16001),
  });
  const fixture = await mount(390, "light", "populated", true, registry);
  try {
    await page
      .getByRole("textbox", { name: "Message agent...", exact: true })
      .fill("Keep my draft");
    await page.getByRole("button", { name: "Large draft", exact: true }).click();
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent("This draft exceeds 16,000 characters.");
    expect(fixture.repository.getSnapshot().data.tasks.researcher).toBe("Keep my draft");
    expectOnlyComposerInitialization(fixture.prepareChat);
    await act(async () => {
      fixture.repository.change((data) => ({ ...data, selectedDotId: "unnamed" }));
    });
    expect(fixture.container.textContent).not.toContain("CHORDS_EXTENSION_INVALID");
  } finally {
    await fixture.cleanup();
  }
});

test("the Amble composer blocks invalid sources and retains its draft when the bot is named", async () => {
  const fixture = await mount(390, "light", "unnamed", true);
  try {
    const input = page.getByRole("textbox", { name: "Message agent...", exact: true });
    const send = page.getByRole("button", { name: "Send message", exact: true });
    await input.fill("Unsent canonical draft");
    await expect.element(send).toBeDisabled();
    await act(async () => {
      fixture.repository.change(nameFixtureBot);
    });
    await expect.element(input).toHaveValue("Unsent canonical draft");
    await expect.element(send).toBeEnabled();
    await page.getByRole("button", { name: "Add source page link", exact: true }).click();
    const source = page.getByRole("textbox", { name: "Source page URL", exact: true });
    await source.fill("https://");
    await expect.element(send).toBeDisabled();
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent("Enter a complete http or https source URL.");
    await source.fill("https://example.com/source");
    await expect.element(send).toBeEnabled();
    await expect.element(input).toHaveValue("Unsent canonical draft");
    expect(composerHostEdges.dispatch).not.toHaveBeenCalled();
    expectOnlyComposerInitialization(fixture.prepareChat);
  } finally {
    await fixture.cleanup();
  }
});

function nameFixtureBot(data: DotsData): DotsData {
  return {
    ...data,
    dots: data.dots.map((dot) => (dot.id === "unnamed" ? { ...dot, name: "Named bot" } : dot)),
  };
}

function expectOnlyComposerInitialization(
  prepare: ReturnType<typeof vi.fn<DotsWorkspaceActions["prepareChat"]>>,
) {
  expect(prepare).toHaveBeenCalled();
  for (const call of prepare.mock.calls) {
    expect(call[3]).toEqual({ draftId: expect.any(String), initializeOnly: true });
  }
  expect(composerHostEdges.dispatch).not.toHaveBeenCalled();
}

test("the first Send from a Bot with no chats creates its chat and keeps the composer", async () => {
  const hosts = composerHostEdges.hosts;
  composerHostEdges.hosts = [
    {
      serverId: "computer",
      label: "Studio PC",
      appearance: {},
      lifecycle: {},
      connections: [],
      preferredConnectionId: null,
      createdAt: "2026-11-29T00:00:00.000Z",
      updatedAt: "2026-11-29T00:00:00.000Z",
    },
  ];
  // The model this person chose last, without which the screen sends nothing.
  const preferences = await createAgentPreferencesService.load();
  await createAgentPreferencesService.update({
    provider: "codex",
    providerPreferences: { codex: { model: "gpt-6.1-sol" } },
  });
  const fixture = await mount(1440, "light", "fresh");
  // The neutral "Opening conversation…" state replaces the composer; it must never appear.
  let restoringShown = false;
  const watch = new MutationObserver(() => {
    if (fixture.container.querySelector('[data-testid="bot-restoring"]')) restoringShown = true;
  });
  watch.observe(fixture.container, { childList: true, subtree: true });
  try {
    await page.getByRole("button", { name: `Open bot: ${longName}`, exact: true }).click();
    await page.getByRole("textbox", { name: "Message agent...", exact: true }).fill("Plan launch");
    await page.getByRole("button", { name: "Send message", exact: true }).click();
    await vi.waitFor(() => expect(composerHostEdges.dispatch).toHaveBeenCalledTimes(1));
    expect(fixture.repository.getSnapshot().data.chats).toMatchObject([
      { dotId: "researcher", draftId: "researcher-landing-draft", agentId: null },
    ]);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(composerHostEdges.dispatch).toHaveBeenCalledTimes(1);
    expect(restoringShown).toBe(false);
  } finally {
    watch.disconnect();
    composerHostEdges.hosts = hosts;
    await createAgentPreferencesService.update(() => preferences);
    await fixture.cleanup();
  }
});
