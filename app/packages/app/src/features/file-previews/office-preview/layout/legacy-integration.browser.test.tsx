import { cleanup, render } from "@testing-library/react";
import { createElement, type ElementType } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { page, commands } from "vitest/browser";
import { OfficePreview } from "../preview";
import { richLegacyPpt } from "./legacy-fixtures";
import { i18n } from "@/i18n/i18next";

vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  return {
    withUnistyles: (Component: ElementType) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: typeof lightTheme) => object }) {
        return createElement(Component, { ...props, ...uniProps?.(lightTheme) });
      },
    useUnistyles: () => ({ theme: lightTheme, rt: { breakpoint: "lg" } }),
    UnistylesRuntime: { themeName: "light", getTheme: () => lightTheme },
    StyleSheet: {
      create: (input: object | ((theme: typeof lightTheme) => object)) =>
        typeof input === "function" ? input(lightTheme) : input,
      absoluteFillObject: { position: "absolute", inset: 0 },
    },
  };
});
afterEach(cleanup);
const surfaceStyle = { display: "flex", height: "100vh" };
test("legacy Layout uses live slide count and retains its selection independently of Reading and hide/show", async () => {
  await i18n.changeLanguage("en");
  await page.viewport(1100, 900);
  const bytes = richLegacyPpt();
  const surface = (enabled = true) => (
    <div style={surfaceStyle}>
      <OfficePreview bytes={bytes} fileName="authored.ppt" enabled={enabled} />
    </div>
  );
  const view = render(surface());
  await expect
    .poll(() => commands.officeLayoutFrameState())
    .toMatchObject({ images: 1, parentAccess: false, network: [] });
  expect((await commands.officeLayoutFrameState()).text).toContain("Current B comes first");
  await expect.element(page.getByText("1 / 2", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Next slide", exact: true }).click();
  await expect
    .poll(async () => (await commands.officeLayoutFrameState()).text)
    .toContain("Current styled A");
  await expect.element(page.getByText("2 / 2", { exact: true })).toBeVisible();
  for (let increment = 1; increment <= 5; increment++) {
    await page.getByRole("button", { name: "Zoom in document", exact: true }).click();
    await expect
      .element(
        page.getByRole("button", { name: `Fit width · ${100 + increment * 10}%`, exact: true }),
      )
      .toBeVisible();
  }
  await commands.officeLayoutScrollThenReading(150);
  await expect
    .element(
      page.getByText(
        "Reading view is unavailable for this document. Choose Layout to see its saved content.",
        { exact: true },
      ),
    )
    .toBeVisible();
  await page.getByRole("button", { name: "Layout", exact: true }).click();
  await expect
    .poll(async () => (await commands.officeLayoutFrameState()).text)
    .toContain("Current styled A");
  await expect
    .poll(async () => (await commands.officeLayoutFrameState()).scrollY)
    .toBeGreaterThan(140);
  view.rerender(surface(false));
  await expect
    .poll(() => document.querySelectorAll('[data-testid="office-layout"]').length)
    .toBe(0);
  view.rerender(surface());
  await expect
    .poll(async () => (await commands.officeLayoutFrameState()).text)
    .toContain("Current styled A");
  expect((await commands.officeLayoutFrameState()).text).not.toContain("Obsolete A");
});
