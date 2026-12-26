import { useCallback, useState } from "react";
import { flushSync } from "react-dom";
import { createRegistriesRoot } from "@/core-actions/testing";
import Maximize from "lucide-react-native/icons/maximize";
import Smartphone from "lucide-react-native/icons/smartphone";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { BrowserViewport } from "@/desktop/browser/store";
import {
  PreviewCustomDimensions,
  PreviewDimensionsPicker,
  usePreviewDimensions,
} from "./dimensions";

vi.mock("react-native-unistyles", async () => {
  const { lightTheme: theme } = await import("@/styles/theme");
  const { useWindowDimensions } = await import("react-native");
  return {
    useUnistyles: () => ({
      theme,
      rt: { breakpoint: useWindowDimensions().width < 720 ? "sm" : "lg" },
    }),
    withUnistyles: <T,>(component: T) => component,
    UnistylesRuntime: { themeName: "light" },
    StyleSheet: {
      create: <T,>(styles: T | ((value: typeof theme) => T)) =>
        typeof styles === "function" ? (styles as (value: typeof theme) => T)(theme) : styles,
    },
  };
});

const presets = [
  { id: "responsive", name: "Responsive", width: null, height: null, icon: Maximize },
  { id: "phone", name: "iPhone 14", width: 390, height: 844, icon: Smartphone },
];
const changes: BrowserViewport[] = [];
const savedCustomViewport: BrowserViewport = { mode: "fixed", width: 720, height: 900 };
const container = document.createElement("div");
container.style.cssText =
  "padding:16px; background:#fafafa; max-width:100%; box-sizing:border-box;";
document.body.append(container);
const root = createRegistriesRoot(container);

function Fixture({ initial = { mode: "responsive" } }: { initial?: BrowserViewport }) {
  const [viewport, setViewport] = useState(initial);
  const change = useCallback((next: BrowserViewport) => {
    changes.push(next);
    setViewport(next);
  }, []);
  const select = useCallback(
    (id: string) => {
      change(id === "phone" ? { mode: "fixed", width: 390, height: 844 } : { mode: "responsive" });
    },
    [change],
  );
  let selectedId: string | null = null;
  if (viewport.mode === "responsive") selectedId = "responsive";
  else if (viewport.width === 390 && viewport.height === 844) selectedId = "phone";
  const dimensions = usePreviewDimensions({
    scopeKey: "browser",
    viewport,
    presets,
    selectedId,
    onSelectPreset: select,
  });
  return (
    <>
      <ReducedMotionConfig mode={ReduceMotion.Always} />
      <PreviewDimensionsPicker
        dimensions={dimensions}
        onChange={change}
        label="Preview dimensions"
      />
      <PreviewCustomDimensions dimensions={dimensions} onChange={change} />
    </>
  );
}

afterEach(() => {
  flushSync(() => root.render(null));
  changes.length = 0;
  container.style.width = "";
});
afterAll(() => {
  root.unmount();
  container.remove();
});

for (const width of [320, 390, 480, 1024]) {
  test(`Custom appears in the preset list and reveals readable fields below it at ${width}px`, async () => {
    // The browser harness stubs native sheets. Select through the desktop menu,
    // then exercise the real responsive field layout at the requested width.
    await page.viewport(1024, 760);
    flushSync(() => root.render(<Fixture />));
    await expect.element(page.getByTestId("studio-custom-dimensions")).not.toBeInTheDocument();
    await page.getByTestId("studio-dimensions").click();
    await expect.element(page.getByTestId("studio-preset-phone")).toBeVisible();
    await page.getByTestId("studio-custom-option").click();
    await expect.element(page.getByTestId("studio-custom-dimensions")).toBeVisible();
    await page.viewport(width, 760);
    const compact = width < 720;
    await expect
      .poll(() => page.getByTestId("studio-size-apply").element().getBoundingClientRect().height)
      .toBe(compact ? 44 : 32);
    expect(changes).toEqual([]);
    const fields = page.getByTestId("studio-custom-dimensions").element();
    const selector = page.getByTestId("studio-dimensions-selector-row").element();
    expect(fields.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      selector.getBoundingClientRect().bottom,
    );
    expect(fields.getBoundingClientRect().right).toBeLessThanOrEqual(width);
    // This standalone fixture leaves toolbar composition to the pane's integration tests.
    expect(selector.contains(fields)).toBe(false);
    const apply = page.getByTestId("studio-size-apply").element();
    const widthInput = page
      .getByTestId("studio-width")
      .element()
      .parentElement!.getBoundingClientRect();
    const heightInput = page
      .getByTestId("studio-height")
      .element()
      .parentElement!.getBoundingClientRect();
    expect(widthInput.width).toBeGreaterThanOrEqual(compact ? 128 : 80);
    expect(heightInput.width).toBeGreaterThanOrEqual(compact ? 128 : 80);
    if (width >= 480) {
      // With room to spare, width, height and Apply share one line.
      expect(Math.abs(widthInput.bottom - heightInput.bottom)).toBeLessThanOrEqual(1);
      expect(
        Math.abs(widthInput.bottom - apply.getBoundingClientRect().bottom),
      ).toBeLessThanOrEqual(1);
      expect(widthInput.right).toBeLessThanOrEqual(apply.getBoundingClientRect().left);
      expect(apply.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        fields.getBoundingClientRect().bottom,
      );
      expect(fields.getBoundingClientRect().height).toBeLessThan(100);
    } else {
      expect(Math.abs(widthInput.bottom - heightInput.bottom)).toBeLessThanOrEqual(1);
      expect(apply.getBoundingClientRect().top).toBeGreaterThanOrEqual(heightInput.bottom);
    }
    if (compact) {
      expect(apply.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    } else {
      // Desktop custom sizing stays within the existing toolbar row.
      expect(fields.getBoundingClientRect().height).toBeLessThanOrEqual(32);
      expect(widthInput.height).toBe(apply.getBoundingClientRect().height);
      expect(heightInput.height).toBe(apply.getBoundingClientRect().height);
    }
    expect(
      parseFloat(
        getComputedStyle(page.getByText("Apply size", { exact: true }).element()).fontSize,
      ),
    ).toBeGreaterThanOrEqual(14);
    await page.getByTestId("studio-width").fill("720");
    await page.getByTestId("studio-height").fill("1080");
    await page.getByTestId("studio-size-apply").click();
    expect(changes).toEqual([{ mode: "fixed", width: 720, height: 1080 }]);
    await expect.element(page.getByTestId("studio-dimensions")).toHaveTextContent("Custom");
    await page.screenshot({
      path: `../../../../../../../output/preview-size-compact-20261017/custom-${width}.png`,
    });
    await page.viewport(1024, 760);
    await expect
      .poll(() => page.getByTestId("studio-size-apply").element().getBoundingClientRect().height)
      .toBe(32);
    await page.getByTestId("studio-dimensions").click();
    await page.getByTestId("studio-preset-phone").click();
    await expect.element(page.getByTestId("studio-custom-dimensions")).not.toBeInTheDocument();
    expect(changes.at(-1)).toEqual({ mode: "fixed", width: 390, height: 844 });
  });
}

test("rotation is an accessible icon, swaps fixed dimensions, and is disabled for Responsive", async () => {
  flushSync(() => root.render(<Fixture />));
  const rotate = page.getByRole("button", { name: "Rotate preview", exact: true });
  await expect.element(rotate).toBeDisabled();
  await page.getByTestId("studio-dimensions").click();
  await page.getByTestId("studio-preset-phone").click();
  expect(rotate.element().textContent).toBe("");
  await rotate.click();
  expect(changes.at(-1)).toEqual({ mode: "fixed", width: 844, height: 390 });
  await expect.element(page.getByTestId("studio-custom-dimensions")).not.toBeInTheDocument();
  await expect
    .element(page.getByTestId("studio-dimensions"))
    .toHaveTextContent("iPhone 14 · 844×390");
  await rotate.click();
  expect(changes.at(-1)).toEqual({ mode: "fixed", width: 390, height: 844 });
});

test("invalid dimensions stay editable without changing the preview, then valid input recovers", async () => {
  flushSync(() => root.render(<Fixture />));
  await page.getByTestId("studio-dimensions").click();
  await page.getByTestId("studio-custom-option").click();
  for (const value of ["", "159", "3841", "320.5", "-400"]) {
    await page.getByTestId("studio-width").fill(value);
    await page.getByTestId("studio-size-apply").click();
    await expect.element(page.getByRole("alert")).toHaveTextContent("160 to 3840");
    expect(changes).toEqual([]);
  }
  await page.getByTestId("studio-width").fill("160");
  await page.getByTestId("studio-height").fill("3840");
  await page.getByTestId("studio-size-apply").click();
  expect(changes).toEqual([{ mode: "fixed", width: 160, height: 3840 }]);
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
});

test("a narrow pane wraps only when the controls stop fitting and retains its draft as it grows", async () => {
  await page.viewport(1024, 760);
  flushSync(() => root.render(<Fixture initial={savedCustomViewport} />));
  await page.getByTestId("studio-width").fill("800");
  await page.getByTestId("studio-height").fill("1100");
  const widthInput = page.getByTestId("studio-width").element();
  const heightInput = page.getByTestId("studio-height").element();
  const apply = page.getByTestId("studio-size-apply").element();
  const inputBounds = () => widthInput.parentElement!.getBoundingClientRect();
  for (const panelWidth of [480, 320, 480]) {
    container.style.width = `${panelWidth}px`;
    const fields = page.getByTestId("studio-custom-dimensions").element().getBoundingClientRect();
    if (panelWidth === 320) {
      expect(apply.getBoundingClientRect().top).toBeGreaterThanOrEqual(inputBounds().bottom);
    } else {
      expect(
        Math.abs(apply.getBoundingClientRect().bottom - inputBounds().bottom),
      ).toBeLessThanOrEqual(1);
    }
    expect(apply.getBoundingClientRect().right).toBeLessThanOrEqual(fields.right);
    await expect.element(page.getByTestId("studio-width")).toHaveValue("800");
    await expect.element(page.getByTestId("studio-height")).toHaveValue("1100");
    expect(page.getByTestId("studio-width").element()).toBe(widthInput);
    expect(page.getByTestId("studio-height").element()).toBe(heightInput);
    expect(changes).toEqual([]);
  }
  await page.getByTestId("studio-size-apply").click();
  expect(changes).toEqual([{ mode: "fixed", width: 800, height: 1100 }]);
});

test("Custom entry carries a leading icon consistent with the presets", async () => {
  flushSync(() => root.render(<Fixture />));
  await page.getByTestId("studio-dimensions").click();
  const custom = page.getByTestId("studio-custom-option").element();
  const phone = page.getByTestId("studio-preset-phone").element();
  // Lucide glyphs are omitted by the browser adapter, so assert what the icon
  // supplies: the same leading rail the preset rows draw. A missing leading icon
  // would leave Custom's label one 16pt slot further left than its siblings.
  expect(custom.children.length).toBe(phone.children.length);
  const leadingSlot = (row: Element) => row.children[1]!.getBoundingClientRect();
  expect(leadingSlot(custom).left).toBe(leadingSlot(phone).left);
  expect(leadingSlot(custom).width).toBe(leadingSlot(phone).width);
  const customLabel = page.getByText("Custom", { exact: true }).element();
  const phoneLabel = page.getByText("iPhone 14 · 390×844", { exact: true }).element();
  expect(customLabel.getBoundingClientRect().left).toBe(phoneLabel.getBoundingClientRect().left);
});

test("menu entries render at the larger label size", async () => {
  flushSync(() => root.render(<Fixture />));
  await page.getByTestId("studio-dimensions").click();
  const entries = [
    page.getByText("Custom", { exact: true }).element(),
    page.getByText("iPhone 14 · 390×844", { exact: true }).element(),
  ];
  for (const label of entries) {
    const fontSize = parseFloat(getComputedStyle(label).fontSize);
    expect(fontSize).toBeGreaterThanOrEqual(16);
    expect(fontSize).toBe(parseFloat(getComputedStyle(entries[0]!).fontSize));
  }
});

test("saved custom sizes reopen as Custom and another browser does not inherit their draft", async () => {
  flushSync(() => root.render(<Fixture key="first" initial={savedCustomViewport} />));
  await expect.element(page.getByTestId("studio-width")).toHaveValue("720");
  await page.getByTestId("studio-width").fill("800");
  flushSync(() => root.render(<Fixture key="second" />));
  await expect.element(page.getByTestId("studio-custom-dimensions")).not.toBeInTheDocument();
  await page.getByTestId("studio-dimensions").click();
  await page.getByTestId("studio-custom-option").click();
  await expect.element(page.getByTestId("studio-width")).toHaveValue("390");
  expect(changes).toEqual([]);
});
