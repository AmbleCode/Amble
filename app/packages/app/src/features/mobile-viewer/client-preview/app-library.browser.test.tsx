import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { page, userEvent } from "vitest/browser";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AppLibrary } from "./app-library";
import { useAppLibraryPins, useAppLibraryRecents } from "./app-library-pins";

// The stubbed Unistyles runtime has no breakpoints, so the compact rule the app really uses
// (< md, 720px) is supplied here. Columns still come from the measured container.
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isCompactBreakpoint: (breakpoint?: string) => breakpoint === "xs" || breakpoint === "sm",
  useIsCompactFormFactor: () => window.innerWidth < 720,
}));
// The compact desktop window keeps modal cards above resident app previews.
vi.mock("@/desktop/host", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desktop/host")>()),
  isElectronRuntime: () => true,
}));

interface SavedApp {
  connectionId: string;
  label: string;
}

const COMPACT = 390;
const WIDE = 1024;
const LONG_NAME = "Field Notes — coastal survey team workspace";

function apps(count: number): SavedApp[] {
  return Array.from({ length: count }, (_, index) => ({
    connectionId: `app-${index}`,
    label: index === 1 ? LONG_NAME : `App ${index}`,
  }));
}

let container: HTMLDivElement;
let reactRoot: Root;
let width: number;

async function mount(node: React.ReactNode, viewport = WIDE) {
  width = viewport;
  await page.viewport(viewport, 900);
  container = document.createElement("div");
  Object.assign(container.style, {
    width: `${viewport - 32}px`,
    margin: "16px auto",
    fontFamily: "sans-serif",
  });
  document.body.append(container);
  reactRoot = createRegistriesRoot(container);
  await act(async () => reactRoot.render(node));
  return container;
}

function renderLibrary(
  connections: SavedApp[],
  overrides: {
    open?: (id: string) => void | Promise<void>;
    busy?: boolean;
    onManage?: () => void;
  } = {},
) {
  return (
    <AppLibrary
      connections={connections}
      busy={overrides.busy ?? false}
      error={null}
      onOpen={overrides.open ?? vi.fn()}
      onRefresh={vi.fn()}
      {...(overrides.onManage === undefined ? {} : { onManage: overrides.onManage })}
    />
  );
}

/** The tile root, addressed exactly: the menu, spinner and pin ids share its prefix. */
const tileIn = (root: ParentNode, index: number) =>
  root.querySelector(`[data-testid="shared-app-app-${index}"]`);

const countTiles = (root: ParentNode, count: number) =>
  Array.from({ length: count }, (_, index) => tileIn(root, index)).filter(Boolean).length;

const allTileIds = (root: ParentNode) =>
  Array.from(root.querySelectorAll<HTMLElement>("[data-testid]"))
    .map((node) => node.getAttribute("data-testid") ?? "")
    .filter((id) => /^shared-app-app-\d+$/.test(id));

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  useAppLibraryPins.setState({ pinnedConnectionIds: [] });
  useAppLibraryRecents.setState({ lastOpenedAt: {} });
});

afterEach(async () => {
  if (reactRoot) await act(async () => reactRoot.unmount());
  container?.remove();
});

test("an empty library is one focused invitation prompt with no search and no count", async () => {
  const manage = vi.fn();
  await mount(renderLibrary([], { onManage: manage }), COMPACT);
  await expect.element(page.getByText("Your first app starts with an invitation")).toBeVisible();
  expect(page.getByRole("textbox", { name: "Search shared apps" }).query()).toBeNull();
  expect(container.textContent).not.toContain("apps shared with you");
  expect(container.querySelector('[data-testid^="shared-app-app-"]')).toBeNull();
  await page.getByRole("button", { name: "Add app invitation" }).click();
  expect(manage).toHaveBeenCalledOnce();
});

test.each([WIDE, COMPACT])(
  "a sole app opens from its icon and name at width %i",
  async (viewport) => {
    const open = vi.fn();
    await mount(renderLibrary(apps(1), { open }), viewport);
    await expect.element(page.getByTestId("app-library-content")).toBeVisible();
    expect(container.querySelector('[data-testid="app-library-spotlight"]')).toBeNull();
    expect(countTiles(container, 1)).toBe(1);
    expect(container.textContent).not.toContain("App-only");
    const tile = page.getByRole("button", { name: "Open App 0", exact: true });
    expect(tile.element()).toBe(page.getByTestId("shared-app-app-0-open").element());
    expect(page.getByText("Open App 0", { exact: true }).query()).toBeNull();
    expect(page.getByRole("textbox", { name: "Search shared apps" }).query()).toBeNull();
    await expect.element(page.getByText("1 app shared with you")).toBeVisible();
    await page.getByText("A0", { exact: true }).click();
    expect(open).toHaveBeenCalledOnce();
    await page.getByText("App 0", { exact: true }).click();
    expect(open).toHaveBeenCalledTimes(2);
    tile.element().focus();
    await userEvent.keyboard("{Enter}");
    expect(open).toHaveBeenCalledTimes(3);
    await userEvent.keyboard(" ");
    expect(open).toHaveBeenCalledTimes(4);
    expect(open).toHaveBeenCalledWith("app-0");
  },
);

test("2 to 7 apps are a grid of tiles only, and no search appears", async () => {
  const open = vi.fn();
  await mount(renderLibrary(apps(5), { open }), COMPACT);
  expect(page.getByRole("textbox", { name: "Search shared apps" }).query()).toBeNull();
  expect(countTiles(container, 5)).toBe(5);
  await page.getByRole("button", { name: "Open App 3" }).click();
  expect(open).toHaveBeenCalledWith("app-3");
});

test("8 or more apps add the jump-back-in row, the search and the All apps heading", async () => {
  const open = vi.fn();
  await mount(renderLibrary(apps(12), { open }), WIDE);
  await expect.element(page.getByText("All apps")).toBeVisible();
  await expect.element(page.getByRole("textbox", { name: "Search shared apps" })).toBeVisible();
  // No app was opened on this device yet, so there is no jump-back-in row to show.
  expect(container.querySelector('[data-testid="app-library-recents"]')).toBeNull();
  await page.getByRole("textbox", { name: "Search shared apps" }).fill("quay-side ledger");
  await expect.element(page.getByText("No apps match your search.")).toBeVisible();
  await page.getByRole("textbox", { name: "Search shared apps" }).fill("app 10");
  await page.getByRole("button", { name: "Open App 10" }).click();
  expect(open).toHaveBeenCalledWith("app-10");
});

test("a long library name stays inside the container and never overflows it", async () => {
  await mount(renderLibrary(apps(30)), COMPACT);
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
  for (const card of allTileIds(container).map((id) =>
    container.querySelector(`[data-testid="${id}"]`),
  )) {
    const hit = card?.querySelector('[role="button"]');
    expect(hit?.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
    expect(hit?.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    expect(card?.getBoundingClientRect().right).toBeLessThanOrEqual(width);
  }
  expect(countTiles(container, 30)).toBe(30);
});

test.each([1, 5])(
  "only the tapped tile spins while opening in a library of %i apps",
  async (count) => {
    let settle: (() => void) | null = null;
    const open = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          settle = resolve;
        }),
    );
    const index = count === 1 ? 0 : 2;
    await mount(renderLibrary(apps(count), { open }), COMPACT);
    expect(container.querySelectorAll('[data-testid$="-spinner"]')).toHaveLength(0);
    const tile = page.getByRole("button", { name: `Open App ${index}`, exact: true });
    await tile.click();
    await expect.element(page.getByTestId(`shared-app-app-${index}-spinner`)).toBeVisible();
    expect(container.querySelectorAll('[data-testid$="-spinner"]')).toHaveLength(1);
    // A second activation must not submit another open while the first is pending.
    tile.element().dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(open).toHaveBeenCalledOnce();
    await act(async () => {
      settle?.();
      await Promise.resolve();
    });
    expect(container.querySelectorAll('[data-testid$="-spinner"]')).toHaveLength(0);
    await tile.click();
    expect(open).toHaveBeenCalledTimes(2);
    await act(async () => settle?.());
  },
);

test("pin and unpin are reachable from the tile menu without hovering on a compact width", async () => {
  await mount(renderLibrary(apps(5)), COMPACT);
  const menu = page.getByTestId("shared-app-app-4-menu");
  // Always visible on compact: no hover, no long press, no keyboard needed.
  await expect.element(menu).toBeVisible();
  await menu.click();
  await page.getByTestId("shared-app-app-4-menu-pin").click();
  await expect.element(page.getByTestId("shared-app-app-4-pin")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Open App 4, pinned" })).toBeVisible();
  await page.getByTestId("shared-app-app-4-menu").click();
  await page.getByTestId("shared-app-app-4-menu-pin").click();
  expect(container.querySelector('[data-testid="shared-app-app-4-pin"]')).toBeNull();
});

test("the tile menu also states what an app-only viewer may do with the app", async () => {
  await mount(renderLibrary(apps(2)), COMPACT);
  await page.getByTestId("shared-app-app-0-menu").click();
  await page.getByTestId("shared-app-app-0-menu-about").click();
  await expect.element(page.getByRole("dialog")).toBeVisible();
  expect(container.querySelector('[data-testid="shared-app-about"]')).toBeNull();
  await expect
    .element(
      page.getByText(
        /You can use this app\. Its project, files and developer tools stay with the person who shared it\./,
      ),
    )
    .toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  expect(page.getByRole("dialog").query()).toBeNull();
});

test("the header options menu keeps Refresh, invitation and Manage connections", async () => {
  const refresh = vi.fn();
  const manage = vi.fn();
  await mount(
    <AppLibrary
      connections={apps(3)}
      busy={false}
      error={null}
      onOpen={vi.fn()}
      onRefresh={refresh}
      onManage={manage}
    />,
    COMPACT,
  );
  await page.getByTestId("app-library-options").click();
  await page.getByTestId("app-library-options-refresh").click();
  expect(refresh).toHaveBeenCalledOnce();
  await page.getByTestId("app-library-options").click();
  await page.getByTestId("app-library-options-manage").click();
  expect(manage).toHaveBeenCalledOnce();
});

test("an app opened on this device leads the jump-back-in row", async () => {
  const open = vi.fn();
  await mount(renderLibrary(apps(12), { open }), WIDE);
  await page.getByRole("button", { name: "Open App 7" }).click();
  await act(async () => {
    useAppLibraryRecents.setState({ lastOpenedAt: { "app-7": 1000 } });
  });
  await expect.element(page.getByText("Jump back in")).toBeVisible();
  const recents = container.querySelector('[data-testid="app-library-recents"]');
  expect(recents?.textContent).toContain("App 7");
  expect(recents?.textContent).not.toContain("App 0");
});

test("a pinned tile leads the library and carries a pin glyph, not colour alone", async () => {
  await mount(renderLibrary(apps(12)), WIDE);
  await act(async () => useAppLibraryPins.setState({ pinnedConnectionIds: ["app-5"] }));
  const content = container.querySelector('[data-testid="app-library-content"]');
  const first = content?.querySelector('[data-testid^="shared-app-app-"]');
  expect(first?.getAttribute("data-testid")).toBe("shared-app-app-5");
  expect(container.querySelector('[data-testid="shared-app-app-5-pin"]')).not.toBeNull();
});

test("every row's cells are the tier's fixed tile width, so columns line up", async () => {
  await mount(renderLibrary(apps(12)), WIDE);
  const widths = new Set(
    allTileIds(container).map((id) =>
      Math.round(container.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect().width),
    ),
  );
  // A stretched cell would make this set as wide as the row.
  expect([...widths]).toEqual([144]);
  // A short last row stays left rather than spreading across the grid width. The column count
  // comes from a measured width, so the test waits for the settled layout and asserts the shape
  // of the grid rather than a fixed column count, which depends on the run's viewport history.
  const measure = () => {
    const rows = Array.from(
      container.querySelectorAll(
        '[data-testid="app-library-content"] [data-testid="app-library-row"]',
      ),
    ).map((row) => Array.from(row.children) as HTMLElement[]);
    const full = rows[0]?.length ?? 0;
    const last = rows[rows.length - 1] ?? [];
    return {
      rows,
      full,
      lastCount: last.length,
      lastLeft: last[0]?.getBoundingClientRect().left ?? NaN,
      firstRowLeft: rows[0]?.[0]?.getBoundingClientRect().left ?? NaN,
      settled: full > 0 && rows.slice(0, -1).every((row) => row.length === full),
    };
  };
  await expect.poll(() => measure().settled && measure().full).toBeTruthy();
  const settled = measure();
  // Every row but the last is full, the last is short, and it keeps the same left rail.
  expect(settled.lastCount).toBeGreaterThan(0);
  expect(settled.lastCount).toBeLessThanOrEqual(settled.full);
  // Column rails are compared with a one-pixel tolerance: rounding two independently measured
  // edges separately lands on either side of a half pixel when the row settles on a fraction.
  expect(Math.abs(settled.lastLeft - settled.firstRowLeft)).toBeLessThanOrEqual(1);
});

test("the 960 column is centred and a sole app stays on the grid's first rail", async () => {
  await mount(renderLibrary(apps(5)), WIDE);
  const box = container.getBoundingClientRect();
  const library = container.querySelector('[data-testid="app-library"]')!.getBoundingClientRect();
  const before = library.left - box.left;
  const after = box.right - library.right;
  expect(Math.round(library.width)).toBe(960);
  expect(Math.abs(before - after)).toBeLessThanOrEqual(1);

  await act(async () => reactRoot.render(renderLibrary(apps(1))));
  const grid = container
    .querySelector('[data-testid="app-library-content"]')!
    .getBoundingClientRect();
  const tile = tileIn(container, 0)!.getBoundingClientRect();
  expect(Math.round(tile.width)).toBe(144);
  expect(Math.abs(tile.left - grid.left)).toBeLessThanOrEqual(1);
});

test("keyboard: the grid is one tab stop, and the arrows walk it by grid position", async () => {
  const open = vi.fn();
  const root = await mount(renderLibrary(apps(12), { open }));

  // Re-read on every use: settling the grid re-renders the cells, so a snapshot taken before
  // the settle is detached by the time a key is dispatched on it.
  const tiles = () =>
    allTileIds(root).map((id) => root.querySelector<HTMLElement>(`[data-testid="${id}-open"]`));
  // Roving tabindex: exactly one cell is reachable with Tab, so the whole grid is one stop
  // rather than one stop per app.
  expect(tiles().filter((tile) => tile?.tabIndex === 0)).toHaveLength(1);
  expect(tiles().filter((tile) => tile?.tabIndex === -1)).toHaveLength(tiles().length - 1);

  // The stride is the rendered column count, read from the live rows rather than assumed. It is
  // read at press time rather than snapshotted: the library derives its column count from a
  // measured width, so an early snapshot can disagree with the settled grid.
  const columns = () =>
    Array.from(
      root.querySelectorAll('[data-testid="app-library-content"] [data-testid="app-library-row"]'),
    )[0]?.children.length ?? 0;
  // The grid settles once its measured width has produced a column count, so the count is
  // required to be stable across a frame before any key is pressed.
  await expect
    .poll(async () => {
      const before = columns();
      await new Promise((resolve) => setTimeout(resolve, 80));
      return before === columns() ? before : -1;
    })
    .toBeGreaterThan(1);
  expect(columns()).toBeLessThan(tiles().length);

  const press = async (key: string, from: HTMLElement) => {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    await act(async () => {
      from.dispatchEvent(event);
    });
    return event;
  };
  // The roving cell is the thing a browser acts on: it is the single tab stop, and it is what
  // the arrow keys move. `document.activeElement` is deliberately not asserted here, because
  // this harness runs with `document.hasFocus() === false`, which makes programmatic focus
  // unobservable even though the roving index and key handling are both real.
  const roving = () => tiles().findIndex((tile) => tile!.tabIndex === 0);

  await press("ArrowRight", tiles()[0]!);
  await expect.poll(() => roving()).toBe(1);

  const stride = columns();
  await press("ArrowDown", tiles()[1]!);
  await expect.poll(() => roving()).toBe(1 + stride);
  // Down crossed a row: the roving cell advanced by exactly the rendered column count, which is
  // the stride a row move has to use. The grid's own shape is asserted separately.

  await press("ArrowLeft", tiles()[1 + stride]!);
  await expect.poll(() => roving()).toBe(stride);

  // Enter and Space open the cell the key came from. These have to be handled on the cell: a
  // web `Pressable` is a real <button> and consumes Enter and Space itself, so neither bubbles.
  await press("Enter", tiles()[stride]!);
  expect(open).toHaveBeenCalledWith(`app-${stride}`);
  open.mockClear();
  await press(" ", tiles()[stride]!);
  expect(open).toHaveBeenCalledWith(`app-${stride}`);
});
test("keyboard: a printable key moves to search and is inserted", async () => {
  const open = vi.fn();
  const root = await mount(renderLibrary(apps(12), { open }));
  const first = root.querySelector<HTMLElement>('[data-testid="shared-app-app-0-open"]')!;

  const event = new KeyboardEvent("keydown", { key: "9", bubbles: true, cancelable: true });
  await act(async () => {
    first.dispatchEvent(event);
  });

  // The character reached the field rather than being swallowed by the grid, and the grid
  // filtered to the one app whose name contains it.
  await expect
    .poll(() => root.querySelector<HTMLInputElement>('[data-testid="app-library-search"]')?.value)
    .toBe("9");
  await expect.poll(() => allTileIds(root)).toEqual(["shared-app-app-9"]);
  expect(open).not.toHaveBeenCalled();
});

test("keyboard: arrow keys are ignored below 8 apps", async () => {
  const open = vi.fn();
  const root = await mount(renderLibrary(apps(4), { open }));
  const first = root.querySelector<HTMLElement>('[data-testid="shared-app-app-0-open"]')!;
  const event = new KeyboardEvent("keydown", {
    key: "ArrowRight",
    bubbles: true,
    cancelable: true,
  });
  await act(async () => {
    first.dispatchEvent(event);
  });
  // There is no grid to walk and no search to type into at this tier.
  expect(event.defaultPrevented).toBe(false);
  expect(root.querySelector('[data-testid="app-library-search"]')).toBeNull();
});
