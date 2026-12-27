import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";

/**
 * Bounded diagnostic: record settled phone font-row geometry and detect label/field overlap.
 * Writes settings-round-3/phone-font-bounds.json and refreshes the settled phone screenshot.
 */

const SHOTS = "../../../output/ui-main-20260921/settings-round-3/current";
const OUT = "../../../output/ui-main-20260921/settings-round-3/phone-font-bounds.json";

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function overlaps(a: Rect | null, b: Rect | null): boolean {
  if (!a || !b) return false;
  const apartVertically = a.y + a.height <= b.y || b.y + b.height <= a.y;
  const apartHorizontally = a.x + a.width <= b.x || b.x + b.width <= a.x;
  return !(apartVertically || apartHorizontally);
}

test("records settled phone font row bounds", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoAppShell(page);
  await page.goto("/settings/appearance");
  // Let the stacked layout settle before measuring.
  await page.waitForTimeout(1500);

  const rows = [
    {
      row: "settings-appearance-font-interface-font",
      title: "Interface font",
      hint: "Used across the app. Leave empty for the system default",
      field: "trigger",
      // The font picker stacks under its label on a phone.
      placement: "below",
    },
    {
      row: "settings-appearance-font-interface-size",
      title: "Interface size",
      hint: "Used for navigation, controls, and labels",
      field: "input",
      // A short number field stays at the end of its label's row.
      placement: "beside",
    },
  ] as const;

  const results: Array<Record<string, unknown>> = [];
  for (const item of rows) {
    const container = page.getByTestId(item.row);
    await expect(container).toBeVisible();
    const title = container.getByText(item.title, { exact: true });
    const hint = container.getByText(item.hint, { exact: true });
    const field =
      item.field === "trigger"
        ? page.getByTestId(`${item.row}-trigger`)
        : container.locator("input").first();
    const [titleBox, hintBox, fieldBox] = await Promise.all([
      title.boundingBox(),
      hint.boundingBox(),
      field.boundingBox(),
    ]);
    // Meaningful regression: the compact stacked rows must measure and not overlap.
    expect(titleBox, `${item.row} title box`).not.toBeNull();
    expect(hintBox, `${item.row} hint box`).not.toBeNull();
    expect(fieldBox, `${item.row} field box`).not.toBeNull();
    expect(overlaps(titleBox, fieldBox), `${item.row} title/field overlap`).toBe(false);
    expect(overlaps(hintBox, fieldBox), `${item.row} hint/field overlap`).toBe(false);
    for (const textBox of [titleBox!, hintBox!]) {
      if (item.placement === "below") {
        expect(textBox.y + textBox.height).toBeLessThanOrEqual(fieldBox!.y);
      } else {
        expect(textBox.x + textBox.width).toBeLessThanOrEqual(fieldBox!.x);
      }
    }
    expect(fieldBox!.x + fieldBox!.width).toBeLessThanOrEqual(390);
    results.push({
      row: item.row,
      title: titleBox,
      hint: hintBox,
      field: fieldBox,
      titleFieldOverlap: overlaps(titleBox, fieldBox),
      hintFieldOverlap: overlaps(hintBox, fieldBox),
    });
  }

  const fs = await import("node:fs/promises");
  const path = await import("node:path");
  await fs.mkdir(path.dirname(OUT), { recursive: true });
  await fs.mkdir(SHOTS, { recursive: true });
  await fs.writeFile(OUT, JSON.stringify(results, null, 2));
  await page.screenshot({ path: `${SHOTS}/settings-appearance-search-reveal-390.png` });
});
