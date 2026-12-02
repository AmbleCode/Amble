import React from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { View } from "react-native";
import { afterAll, afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { LauncherTile, LauncherTilePlaceholder } from "./tile";

const container = document.createElement("div");
container.style.cssText = "padding:24px; max-width:520px; background:#fafafa;";
document.body.append(container);
const root = createRoot(container);
const rowStyle = { flexDirection: "row", gap: 12, width: "100%" } as const;
const gridStyle = { gap: 12 } as const;
const props = {
  name: "Amble",
  projectViewKey: "host:studio",
  iconDataUri: null,
  busy: false,
  disabled: false,
};
function recordPresses() {
  let count = 0;
  return {
    onPress() {
      count++;
    },
    get count() {
      return count;
    },
  };
}
afterEach(() => flushSync(() => root.render(null)));
afterAll(() => {
  root.unmount();
  container.remove();
});

test.each([390, 1024])("only the app icon launches the app at %ipx", async (width) => {
  await page.viewport(width, 844);
  const presses = recordPresses();
  flushSync(() =>
    root.render(
      <View style={rowStyle}>
        <LauncherTile {...props} onPress={presses.onPress} />
      </View>,
    ),
  );
  await page.getByText("Amble", { exact: true }).click();
  expect(presses.count).toBe(0);
  const cell = page.getByTestId("launcher-tile-host:studio");
  await cell.click({ position: { x: 4, y: 4 } });
  expect(presses.count).toBe(0);
  const button = page.getByRole("button", { name: "Open Amble", exact: true });
  const bounds = button.element().getBoundingClientRect();
  expect(bounds.width).toBe(64);
  expect(bounds.height).toBe(64);
  expect(cell.element().getBoundingClientRect().width).toBeGreaterThan(bounds.width);
  await button.click();
  expect(presses.count).toBe(1);
});

test("hover highlights the face of the icon without moving or expanding its button", async () => {
  const presses = recordPresses();
  flushSync(() =>
    root.render(
      <View style={rowStyle}>
        <LauncherTile {...props} onPress={presses.onPress} />
      </View>,
    ),
  );
  const button = page.getByRole("button", { name: "Open Amble", exact: true });
  const label = page.getByText("Amble", { exact: true });
  const highlight = page.getByTestId("launcher-highlight-host:studio");
  await label.hover();
  await expect.element(highlight).toHaveStyle({ opacity: "0" });
  const bounds = button.element().getBoundingClientRect().toJSON();

  await button.hover();
  await expect.element(highlight).toHaveStyle({
    opacity: "1",
    backgroundColor: "rgba(0, 0, 0, 0.06)",
    position: "absolute",
    zIndex: "1",
    pointerEvents: "none",
  });
  expect(highlight.element().getBoundingClientRect().toJSON()).toEqual(bounds);
  expect(button.element().getBoundingClientRect().toJSON()).toEqual(bounds);
  expect(
    getComputedStyle(page.getByTestId("launcher-tile-host:studio").element()).backgroundColor,
  ).toBe("rgba(0, 0, 0, 0)");
  expect(presses.count).toBe(0);

  await label.hover();
  await expect.element(highlight).toHaveStyle({ opacity: "0" });
  await button.click();
  expect(presses.count).toBe(1);
});

test("uploaded artwork keeps hover and press feedback without clipping the image", async () => {
  const artwork = document.createElement("canvas");
  artwork.width = 64;
  artwork.height = 64;
  const drawing = artwork.getContext("2d")!;
  drawing.fillStyle = "#227755";
  drawing.fillRect(0, 0, 64, 64);
  const presses = recordPresses();
  flushSync(() =>
    root.render(
      <View style={rowStyle}>
        <LauncherTile {...props} iconDataUri={artwork.toDataURL()} onPress={presses.onPress} />
      </View>,
    ),
  );
  const button = page.getByRole("button", { name: "Open Amble", exact: true });
  const label = page.getByText("Amble", { exact: true });
  const highlight = page.getByTestId("launcher-highlight-host:studio");
  const image = button.element().querySelector("img")!;
  await image.decode();
  expect(image.naturalWidth).toBe(64);
  expect(getComputedStyle(button.element()).overflow).toBe("visible");
  expect(getComputedStyle(image.parentElement!).borderRadius).toBe("0px");
  await label.hover();
  await page.screenshot({
    path: "../../../../.vitest-screenshots/launcher-icon-idle.png",
    element: container,
  });
  await button.hover();
  await expect.element(highlight).toHaveStyle({
    opacity: "1",
    backgroundColor: "rgba(0, 0, 0, 0.06)",
    zIndex: "1",
  });
  await page.screenshot({
    path: "../../../../.vitest-screenshots/launcher-icon-hover.png",
    element: container,
  });
  await label.hover();
  await userEvent.tab();
  await expect.element(button).toHaveFocus();
  await userEvent.keyboard("[Space>]");
  await expect.element(highlight).toHaveStyle({ opacity: "1" });
  expect(presses.count).toBe(0);
  await userEvent.keyboard("[/Space]");
  await expect.element(highlight).toHaveStyle({ opacity: "0" });
  expect(presses.count).toBe(1);
});

test("apps use compact, unboxed icon-and-name tiles", async () => {
  await page.viewport(1024, 768);
  const presses = recordPresses();
  flushSync(() =>
    root.render(
      <View style={rowStyle}>
        <LauncherTile {...props} onPress={presses.onPress} />
        <LauncherTile
          {...props}
          name="Lens Planner"
          projectViewKey="host:lens"
          onPress={presses.onPress}
        />
      </View>,
    ),
  );
  const tile = page.getByRole("button", { name: "Open Amble", exact: true });
  const cell = page.getByTestId("launcher-tile-host:studio");
  const css = getComputedStyle(cell.element());
  expect(css.backgroundColor).toBe("rgba(0, 0, 0, 0)");
  expect(css.borderTopWidth).toBe("0px");
  expect(css.aspectRatio).toBe("auto");
  const bounds = cell.element().getBoundingClientRect();
  expect(bounds.height).toBeLessThan(170);
  expect(bounds.height).toBeLessThan(bounds.width);
  await tile.click();
  expect(presses.count).toBe(1);
  await page.screenshot({
    path: "../../../../.vitest-screenshots/launcher-unboxed-desktop.png",
    element: container,
  });
});

test("phone tiles keep equal columns, readable names and an unfilled last cell", async () => {
  await page.viewport(390, 844);
  const presses = recordPresses();
  flushSync(() =>
    root.render(
      <View style={gridStyle}>
        <View style={rowStyle}>
          <LauncherTile {...props} onPress={presses.onPress} />
          <LauncherTile
            {...props}
            name="Lens Planner for Photographers"
            projectViewKey="host:lens"
            onPress={presses.onPress}
          />
        </View>
        <View style={rowStyle}>
          <LauncherTile
            {...props}
            name="Notes"
            projectViewKey="host:notes"
            onPress={presses.onPress}
          />
          <LauncherTilePlaceholder />
        </View>
      </View>,
    ),
  );
  const first = page.getByTestId("launcher-tile-host:studio").element();
  const last = page.getByTestId("launcher-tile-host:notes").element();
  expect(first.getBoundingClientRect().width).toBe(last.getBoundingClientRect().width);
  expect(first.getBoundingClientRect().width).toBeGreaterThan(100);
  expect(first.getBoundingClientRect().height).toBeGreaterThan(44);
  expect(container.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  expect(getComputedStyle(last).backgroundColor).toBe("rgba(0, 0, 0, 0)");
  await expect
    .element(page.getByRole("button", { name: "Open Lens Planner for Photographers", exact: true }))
    .toBeVisible();
  await page.screenshot({
    path: "../../../../.vitest-screenshots/launcher-unboxed-phone.png",
    element: container,
  });
});

test("loading keeps the same tile geometry and cannot launch again", async () => {
  const presses = recordPresses();
  flushSync(() =>
    root.render(
      <View style={rowStyle}>
        <LauncherTile {...props} onPress={presses.onPress} />
      </View>,
    ),
  );
  const tile = page.getByRole("button", { name: "Open Amble", exact: true });
  const before = tile.element().getBoundingClientRect().toJSON();
  const cellBefore = page
    .getByTestId("launcher-tile-host:studio")
    .element()
    .getBoundingClientRect()
    .toJSON();
  flushSync(() =>
    root.render(
      <View style={rowStyle}>
        <LauncherTile {...props} busy disabled onPress={presses.onPress} />
      </View>,
    ),
  );
  await expect.element(tile).toBeDisabled();
  await expect.element(tile).toHaveAttribute("aria-busy", "true");
  await tile.hover();
  await expect
    .element(page.getByTestId("launcher-highlight-host:studio"))
    .toHaveStyle({ opacity: "0" });
  await expect.element(page.getByRole("progressbar")).toBeVisible();
  await expect.element(page.getByText("Amble", { exact: true })).toBeVisible();
  await expect.element(page.getByText("Loading...", { exact: true })).toBeVisible();
  expect(tile.element().getBoundingClientRect().toJSON()).toEqual(before);
  expect(
    page.getByTestId("launcher-tile-host:studio").element().getBoundingClientRect().toJSON(),
  ).toEqual(cellBefore);
  tile.element().dispatchEvent(new MouseEvent("click", { bubbles: true }));
  expect(presses.count).toBe(0);
});

test("unavailable apps stay disabled and available apps launch from the keyboard", async () => {
  const presses = recordPresses();
  flushSync(() =>
    root.render(
      <View style={rowStyle}>
        <LauncherTile {...props} disabled onPress={presses.onPress} />
      </View>,
    ),
  );
  const tile = page.getByRole("button", { name: "Open Amble", exact: true });
  await expect.element(tile).toBeDisabled();
  await tile.hover();
  await expect
    .element(page.getByTestId("launcher-highlight-host:studio"))
    .toHaveStyle({ opacity: "0" });
  expect(getComputedStyle(page.getByTestId("launcher-tile-host:studio").element()).opacity).toBe(
    "0.5",
  );
  tile.element().dispatchEvent(new MouseEvent("click", { bubbles: true }));
  expect(presses.count).toBe(0);
  flushSync(() =>
    root.render(
      <View style={rowStyle}>
        <LauncherTile {...props} onPress={presses.onPress} />
      </View>,
    ),
  );
  await userEvent.tab();
  await expect.element(tile).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  expect(presses.count).toBe(1);
});
