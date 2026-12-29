import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, describe, expect, it, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { View } from "react-native";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { RecentPromptsPicker } from "./picker";
import type { RecentPrompt } from "./model";
import type { PromptSearchScope } from "./starred-store";

// Translation is a boundary, but the strings are real: resolve the shipped English
// resource so assertions and screenshots use product copy rather than translation keys.
vi.mock("react-i18next", async () => {
  const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
  function resolveEnglish(key: string): string {
    const value = key
      .split(".")
      .reduce<unknown>(
        (node, part) =>
          node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined,
        en,
      );
    return typeof value === "string" ? value : key;
  }
  return {
    useTranslation: () => ({
      t: (key: string, values: Record<string, string | number> = {}) =>
        resolveEnglish(key).replace(/\{\{(\w+)\}\}/gu, (_match, name: string) =>
          String(values[name]),
        ),
    }),
  };
});

vi.mock("@getpaseo/highlight", () => ({
  darkHighlightColors: {},
  lightHighlightColors: {},
}));

const fixture = vi.hoisted(() => ({ mode: "dark" as "dark" | "light" }));

// Real product palettes and RN-web layout. The native compact sheet is a device gate
// (the bottom-sheet stub renders nothing), so this exercises the desktop popover path.
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
      hairlineWidth: 1,
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

const PARSER_TEXT = "Investigate the parser regression in the streaming reducer";
const MULTILINE_TEXT = "Explain\n\nthe failure path\n\nand propose a fix";
const MULTILINE_EXCERPT = "Explain the failure path and propose a fix";
const SENTINEL = "sentinelterm";
const BEYOND_EXCERPT_TEXT = `Investigate the parser regression\n\n${"z".repeat(160)} ${SENTINEL}`;

const FIXTURE_ITEMS: RecentPrompt[] = [
  { id: "p2", text: PARSER_TEXT, excerpt: PARSER_TEXT },
  { id: "p1", text: MULTILINE_TEXT, excerpt: MULTILINE_EXCERPT },
];

interface PickerControls {
  close: () => void;
  reopen: () => void;
  clearItems: () => void;
}

interface Mounted {
  root: Root;
  container: HTMLDivElement;
  onSelectPrompt: ReturnType<typeof vi.fn>;
  onToggleStar: ReturnType<typeof vi.fn>;
  onScopeChange: ReturnType<typeof vi.fn>;
  onStarDraft: ReturnType<typeof vi.fn>;
  controls: PickerControls;
}

const mounted: Mounted[] = [];
const ANCHOR_CONTAINER_STYLE = { position: "absolute", bottom: 24, left: 24 } as const;
const ANCHOR_STYLE = { width: 32, height: 32 };

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  document.body.style.margin = "0";
});

afterEach(() => {
  for (const entry of mounted.splice(0)) {
    act(() => entry.root.unmount());
    entry.container.remove();
  }
  document.body.style.backgroundColor = "";
  vi.unstubAllGlobals();
});

function mountPicker(
  initialItems: readonly RecentPrompt[],
  extras: {
    scope?: PromptSearchScope;
    availableScopes?: readonly PromptSearchScope[];
    canStarDraft?: boolean;
    withStarToggle?: boolean;
  } = {},
): Mounted {
  const container = document.createElement("div");
  container.style.boxSizing = "border-box";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const onSelectPrompt = vi.fn();
  const onToggleStar = vi.fn();
  const onScopeChange = vi.fn();
  const onStarDraft = vi.fn(() => true);
  let setOpenState: ((open: boolean) => void) | null = null;
  let setItemsState: ((items: readonly RecentPrompt[]) => void) | null = null;
  const controls: PickerControls = {
    close: () => setOpenState?.(false),
    reopen: () => setOpenState?.(true),
    clearItems: () => setItemsState?.([]),
  };
  function Harness() {
    const anchorRef = React.useRef<View | null>(null);
    const [open, setOpen] = React.useState(true);
    const [items, setItems] = React.useState<readonly RecentPrompt[]>(initialItems);
    const [scope, setScope] = React.useState<PromptSearchScope | undefined>(extras.scope);
    setOpenState = setOpen;
    setItemsState = setItems;
    const handleSelect = React.useCallback((promptId: string) => {
      onSelectPrompt(promptId);
      setOpen(false);
    }, []);
    const handleScope = React.useCallback((next: PromptSearchScope) => {
      setScope(next);
      onScopeChange(next);
    }, []);
    return (
      <>
        <ReducedMotionConfig mode={ReduceMotion.Always} />
        <View style={ANCHOR_CONTAINER_STYLE}>
          <View ref={anchorRef} testID="recent-prompts-anchor" style={ANCHOR_STYLE} />
          <RecentPromptsPicker
            open={open}
            onOpenChange={setOpen}
            anchorRef={anchorRef}
            items={items}
            onSelectPrompt={handleSelect}
            scope={scope}
            availableScopes={extras.availableScopes}
            onScopeChange={extras.availableScopes ? handleScope : undefined}
            onToggleStar={extras.withStarToggle ? onToggleStar : undefined}
            onStarDraft={extras.canStarDraft ? onStarDraft : undefined}
            canStarDraft={extras.canStarDraft}
          />
        </View>
      </>
    );
  }
  act(() => root.render(<Harness />));
  const entry = {
    root,
    container,
    onSelectPrompt,
    onToggleStar,
    onScopeChange,
    onStarDraft,
    controls,
  };
  mounted.push(entry);
  return entry;
}

function popover() {
  return page.getByTestId("combobox-desktop-container");
}

async function openPicker(): Promise<void> {
  await expect.element(popover()).toBeVisible();
}

test.each([390, 1024])("recent prompts fit %ipx in both product themes", async (width) => {
  await page.viewport(width, 900);
  for (const mode of ["dark", "light"] as const) {
    fixture.mode = mode;
    document.body.style.backgroundColor = mode === "dark" ? "#151a19" : "#ffffff";
    mountPicker(FIXTURE_ITEMS);
    // Compact widths present the picker as a bottom sheet rather than a popover.
    if (width >= 600) await openPicker();

    await expect.element(page.getByText(PARSER_TEXT)).toBeVisible();
    if (width < 600) await expect.element(popover()).not.toBeInTheDocument();
    await expect.element(page.getByText(MULTILINE_EXCERPT)).toBeVisible();

    const rows = Array.from(
      document.querySelectorAll<HTMLElement>('[data-testid^="recent-prompt-option-"]'),
    );
    expect(rows).toHaveLength(2);
    // The phone's bottom sheet slides up; measure once it has come to rest.
    await expect
      .poll(() => Math.max(...rows.map((row) => row.getBoundingClientRect().bottom)))
      .toBeLessThanOrEqual(window.innerHeight);
    for (const row of rows) {
      expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
      const bounds = row.getBoundingClientRect();
      expect(bounds.top).toBeGreaterThanOrEqual(0);
      expect(bounds.bottom).toBeLessThanOrEqual(window.innerHeight);
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);

    await page.screenshot({
      path: `../../../../.vitest-screenshots/recent-prompts-${mode}-${width}.png`,
    });

    const entry = mounted.pop();
    if (entry) {
      act(() => entry.root.unmount());
      entry.container.remove();
    }
  }
});

describe("recent prompts picker", () => {
  it("searches beyond the clamped excerpt and inserts the full original text", async () => {
    await page.viewport(1024, 900);
    const entry = mountPicker([
      { id: "p1", text: BEYOND_EXCERPT_TEXT, excerpt: BEYOND_EXCERPT_TEXT },
    ]);
    await openPicker();

    await page.getByPlaceholder("Search prompts...").fill(SENTINEL);
    await expect.element(page.getByTestId("recent-prompt-option-p1")).toBeVisible();
    await page.getByTestId("recent-prompt-option-p1").click();

    expect(entry.onSelectPrompt).toHaveBeenCalledWith("p1");
  });

  it("selects with the keyboard and closes on Escape", async () => {
    await page.viewport(1024, 900);
    const entry = mountPicker(FIXTURE_ITEMS);
    await openPicker();

    await userEvent.keyboard("{Enter}");
    expect(entry.onSelectPrompt).toHaveBeenCalledWith("p2");

    const reopened = mountPicker(FIXTURE_ITEMS);
    await openPicker();
    await userEvent.keyboard("{Escape}");

    await expect.element(popover()).not.toBeInTheDocument();
    expect(reopened.onSelectPrompt).not.toHaveBeenCalled();
  });

  it("shows empty and no-match states", async () => {
    await page.viewport(1024, 900);
    mountPicker([]);
    await openPicker();
    await expect.element(page.getByText("No prompts loaded in this conversation")).toBeVisible();

    const empty = mounted.pop();
    if (empty) {
      act(() => empty.root.unmount());
      empty.container.remove();
    }

    mountPicker(FIXTURE_ITEMS);
    await openPicker();
    await page.getByPlaceholder("Search prompts...").fill("no-such-prompt");

    await expect.element(page.getByText("No matching prompts")).toBeVisible();
  });

  it("resets the query on a parent-controlled close and shows the empty list on reopen", async () => {
    await page.viewport(1024, 900);
    const entry = mountPicker(FIXTURE_ITEMS);
    await openPicker();

    await page.getByPlaceholder("Search prompts...").fill("no-such-prompt");
    await expect.element(page.getByText("No matching prompts")).toBeVisible();

    act(() => entry.controls.close());
    await expect.element(popover()).not.toBeInTheDocument();

    act(() => entry.controls.clearItems());
    act(() => entry.controls.reopen());
    await openPicker();

    await expect.element(page.getByText("No prompts loaded in this conversation")).toBeVisible();
    await expect.element(page.getByText("No matching prompts")).not.toBeInTheDocument();
    expect(entry.onSelectPrompt).not.toHaveBeenCalled();
  });

  it("toggles stars without selecting and switches scope tabs", async () => {
    await page.viewport(1024, 900);
    const entry = mountPicker(
      [
        {
          id: "star-1",
          text: "Starred prompt",
          excerpt: "Starred prompt",
          starredId: "star-1",
          section: "starred",
        },
        {
          id: "rec-1",
          text: "Recent prompt",
          excerpt: "Recent prompt",
          starredId: null,
          section: "recent",
        },
      ],
      {
        scope: "all",
        availableScopes: ["thread", "project", "all"],
        canStarDraft: true,
        withStarToggle: true,
      },
    );
    await openPicker();

    await page.getByTestId("recent-prompt-star-rec-1").click();
    expect(entry.onToggleStar).toHaveBeenCalledWith(expect.objectContaining({ id: "rec-1" }));
    expect(entry.onSelectPrompt).not.toHaveBeenCalled();
    await expect.element(popover()).toBeVisible();

    await page.getByTestId("prompt-search-scope-project").click();
    expect(entry.onScopeChange).toHaveBeenCalledWith("project");

    await page.getByTestId("prompt-search-star-draft").click();
    expect(entry.onStarDraft).toHaveBeenCalledTimes(1);
  });
});
