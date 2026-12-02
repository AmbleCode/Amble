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
  return !(a.y + a.height <= b.y || b.y + b.height <= a.y);
}

test("records settled phone font row bounds", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoAppShell(page);
  await page.goto("/settings/appearance");
  await page.getByRole("button", { name: "Fonts & code", exact: true }).click();
  // Let the stacked layout settle before measuring.
  await page.waitForTimeout(1500);

  const rows = [
    {
      row: "settings-appearance-font-interface-font",
      title: "Interface font",
      hint: "Used across the app. Leave empty for the system default",
      field: "trigger",
    },
    {
      row: "settings-appearance-font-interface-size",
      title: "Interface size",
      hint: "Used for navigation, controls, and labels",
      field: "trigger",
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
    // The label/hint bottoms precede the field top.
    expect(titleBox!.y + titleBox!.height).toBeLessThanOrEqual(fieldBox!.y);
    expect(hintBox!.y + hintBox!.height).toBeLessThanOrEqual(fieldBox!.y);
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
