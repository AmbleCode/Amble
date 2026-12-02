import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { SourceFixture } from "./source-chooser-fixture";

const container = document.createElement("div");
document.body.append(container);
const root = createRoot(container);
const open = vi.fn();
afterEach(() => {
  flushSync(() => root.render(null));
  open.mockClear();
});
afterAll(() => {
  root.unmount();
  container.remove();
});

for (const width of [320, 390, 1024]) {
  test(`stacked desktop action and visible Quick Access fit ${width}px`, async () => {
    await page.viewport(width, 700);
    flushSync(() => root.render(<SourceFixture onOpen={open} />));
    await expect.element(page.getByRole("button", { name: "View whole desktop" })).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Refresh desktop status" }))
      .not.toBeInTheDocument();
    await expect.element(page.getByText("Quick Access apps")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Open Notes" })).toBeVisible();
    expect(open).not.toHaveBeenCalled();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../.vitest-screenshots/remote-desktop-start-${width}.png`,
    });
    await page.getByRole("button", { name: "Open Notes" }).click();
    expect(open).toHaveBeenCalledWith("app");
  });
}
