// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { flushSync } from "react-dom";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterAll, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { MediaStrip } from "./media-strip";

function shot(color: string, label: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="288" height="180"><rect width="288" height="180" fill="${color}"/><text x="24" y="100" font-size="28" font-family="sans-serif">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const urls = ["#e9d5ff", "#bfdbfe", "#bbf7d0", "#fed7aa", "#fecaca"].map((color, index) =>
  shot(color, `Screenshot ${index + 1}`),
);

const container = document.createElement("div");
container.style.width = "1048px";
container.style.padding = "16px";
container.style.background = "#161719";
document.body.appendChild(container);
const root = createRegistriesRoot(container);

afterAll(() => root.unmount());

function scroller() {
  return container.querySelector<HTMLElement>('[data-testid="plugin-media-strip"]')!;
}

test("desktop arrows and the keyboard scroll the screenshots", async () => {
  await page.viewport(1100, 400);
  await i18n.changeLanguage("en");
  flushSync(() => root.render(<MediaStrip urls={urls} />));

  const previous = page.getByRole("button", { name: "Previous screenshots" });
  const next = page.getByRole("button", { name: "Next screenshots" });
  await expect.element(next).toBeVisible();
  await expect.element(previous).toBeDisabled();
  await page.screenshot({ path: ".vitest-screenshots/plugin-media-strip.png" });

  await next.click();
  await expect.poll(() => scroller().scrollLeft).toBeGreaterThan(100);
  await expect.element(previous).toBeEnabled();
  await next.click();
  await expect.element(next).toBeDisabled();

  await previous.click();
  await previous.click();
  await expect.poll(() => scroller().scrollLeft).toBe(0);

  // Tabbing to a clipped screenshot brings it into view.
  page.getByRole("button", { name: "Open image" }).first().element().focus();
  for (let step = 1; step < urls.length; step += 1) await userEvent.tab();
  await expect.poll(() => scroller().scrollLeft).toBeGreaterThan(100);
});

test("a phone-width window keeps the swipeable row without arrows", async () => {
  flushSync(() => root.render(null));
  await page.viewport(390, 700);
  container.style.width = "358px";
  flushSync(() => root.render(<MediaStrip urls={urls} />));

  await expect.poll(() => scroller().scrollWidth).toBeGreaterThan(scroller().clientWidth);
  expect(getComputedStyle(scroller()).overflowX).toBe("auto");
  await expect
    .element(page.getByRole("button", { name: "Next screenshots" }))
    .not.toBeInTheDocument();
});
