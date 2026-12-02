import { createElement, type ElementType } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";
import { OfficePreview } from "./preview";
import { docxFixture, legacyPptFixture, packageFixture } from "./fixtures";
import { readOfficeDocument } from "./read";

const appearance = vi.hoisted(() => ({ dark: false, enlarged: false }));
// Use actual theme values; Unistyles' native runtime alone is replaced for browser tests.
vi.mock("react-native-unistyles", async () => {
  const { lightTheme, darkTheme } = await import("@/styles/theme");
  const theme = () => {
    const value = appearance.dark ? darkTheme : lightTheme;
    return appearance.enlarged
      ? ({
          ...value,
          fontSize: Object.fromEntries(
            Object.entries(value.fontSize).map(([k, n]) => [k, n * 1.5]),
          ),
        } as Theme)
      : value;
  };
  return {
    useUnistyles: () => ({ theme: theme(), rt: { breakpoint: "lg" } }),
    UnistylesRuntime: { themeName: "light", getTheme: theme },
    withUnistyles: (Component: ElementType) =>
      function Themed({ uniProps, ...props }: { uniProps?: (value: Theme) => object }) {
        return createElement(Component, { ...props, ...uniProps?.(theme()) });
      },
    StyleSheet: {
      absoluteFillObject: {
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
      },
      create: (input: object | ((value: Theme) => object)) => {
        if (typeof input !== "function") return input;
        const output = {};
        for (const key of Object.keys(input(theme())))
          Object.defineProperty(output, key, {
            enumerable: true,
            get: () => (input(theme()) as Record<string, unknown>)[key],
          });
        return output;
      },
    },
  };
});
afterEach(() => {
  void i18n;
  cleanup();
  appearance.dark = false;
  appearance.enlarged = false;
});
const surfaceStyle = { display: "flex", height: "100vh", width: "100%" };
function surface(bytes: Uint8Array, fileName: string, enabled = true) {
  return (
    <div style={surfaceStyle}>
      <OfficePreview bytes={bytes} fileName={fileName} enabled={enabled} />
    </div>
  );
}

const evidence = (name: string) =>
  `../../../../../../../output/file-viewers-sonnet-20261008/browser/office-${name}.png`;
const chip = (label: string) =>
  page.getByRole("button", { name: `${label}: preview details`, exact: true });
const reading = () => page.getByRole("button", { name: "Reading", exact: true }).click();

test("find navigates beyond the 100-block part and retains query on authorized hide/show", async () => {
  await page.viewport(1200, 900);
  const paragraphs = Array.from(
    { length: 102 },
    (_, i) => `<w:p><w:r><w:t>${i === 101 ? "Distant target" : `Paragraph ${i}`}</w:t></w:r></w:p>`,
  ).join("");
  const bytes = packageFixture({
    "word/document.xml": `<w:document xmlns:w="word"><w:body>${paragraphs}</w:body></w:document>`,
  });
  const view = render(surface(bytes, "parts.docx"));
  await reading();
  await expect.element(page.getByText("Paragraph 0", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Find", exact: true }).click();
  const input = page.getByRole("textbox", { name: "Find in document", exact: true });
  await input.fill("Distant target");
  await expect.element(page.getByText("Distant target", { exact: true })).toBeVisible();
  await expect.element(page.getByText("Part 2 of 2", { exact: true })).toBeVisible();
  view.rerender(surface(bytes.slice(), "parts.docx", false));
  expect(view.container.textContent).toBe("");
  view.rerender(surface(bytes.slice(), "parts.docx"));
  await expect.element(input).toHaveValue("Distant target");
  await expect.element(page.getByText("Distant target", { exact: true })).toBeVisible();
  view.rerender(surface(docxFixture(), "replacement.docx"));
  await reading();
  await expect
    .element(page.getByRole("heading", { name: "Quarterly project plan", exact: true }))
    .toBeVisible();
  expect(input.elements()).toHaveLength(0);
});

test("table row pagination remains selected across authorized hide/show", async () => {
  const rows = Array.from(
    { length: 21 },
    (_, i) => `<w:tr><w:tc><w:p><w:r><w:t>Row value ${i}</w:t></w:r></w:p></w:tc></w:tr>`,
  ).join("");
  const bytes = packageFixture({
    "word/document.xml": `<w:document xmlns:w="word"><w:body><w:tbl>${rows}</w:tbl></w:body></w:document>`,
  });
  const view = render(surface(bytes, "table.docx"));
  await reading();
  await expect
    .element(page.getByRole("button", { name: "Previous rows", exact: true }))
    .toBeDisabled();
  await page.getByRole("button", { name: "Next rows", exact: true }).click();
  await expect.element(page.getByText("Row value 20", { exact: true })).toBeVisible();
  view.rerender(surface(bytes.slice(), "table.docx", false));
  view.rerender(surface(bytes.slice(), "table.docx"));
  await expect.element(page.getByText("Row value 20", { exact: true })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Next rows", exact: true })).toBeDisabled();
});

async function tabTo(name: string, limit = 16) {
  for (let i = 0; i < limit; i += 1) {
    await userEvent.tab();
    const active = document.activeElement?.getAttribute("aria-label");
    if (active === name) return;
  }
  throw new Error(`Focus never reached "${name}" within ${limit} tabs`);
}

test.each([false, true])("real DOCX content at compact width, dark=%s", async (dark) => {
  appearance.dark = dark;
  await page.viewport(390, 844);
  const bytes = docxFixture();
  // Keep browser decoder failure distinct from RN rendering/layout failure.
  await expect(readOfficeDocument(bytes, "plan.docx")).resolves.toMatchObject({
    pages: [
      {
        blocks: expect.arrayContaining([
          { kind: "heading", text: "Quarterly project plan", level: 1 },
        ]),
      },
    ],
  });
  const view = render(surface(bytes, "plan.docx"));
  await reading();
  await expect.element(page.getByRole("heading", { name: "Quarterly project plan" })).toBeVisible();
  await expect.element(page.getByText("First usable delivery", { exact: true })).toBeVisible();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  expect(view.container.querySelectorAll("a, iframe, img, script")).toHaveLength(0);
  await page.screenshot({ path: evidence(`compact-${dark ? "dark" : "light"}`) });
  // The fidelity chip replaces the always-visible notice and the About button.
  await expect
    .element(page.getByText(/Reading view shows selectable text and tables/))
    .not.toBeInTheDocument();
  const disclosure = chip("Content preview");
  await disclosure.click();
  await expect.element(disclosure).toHaveAttribute("aria-expanded", "true");
  await expect
    .element(page.getByText(/Reading view shows selectable text and tables/))
    .toBeVisible();
  await expect.element(page.getByText(/Links and macros are inactive/)).toBeVisible();
  view.rerender(surface(bytes.slice(), "plan.docx", false));
  view.rerender(surface(bytes.slice(), "plan.docx"));
  await expect.element(disclosure).toHaveAttribute("aria-expanded", "true");
  await expect
    .element(page.getByText(/Reading view shows selectable text and tables/))
    .toBeVisible();
  await disclosure.click();
  await expect
    .element(page.getByText(/Reading view shows selectable text and tables/))
    .not.toBeInTheDocument();
});

test("find marks matches, reports the count and closes with Escape", async () => {
  await page.viewport(1200, 800);
  render(surface(docxFixture(), "plan.docx"));
  await reading();
  await expect.element(page.getByText("First usable delivery", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Find", exact: true }).click();
  const field = page.getByRole("textbox", { name: "Find in document", exact: true });
  await field.fill("USABLE");
  await expect.element(page.getByText("1 of 1", { exact: true }).first()).toBeVisible();
  await field.fill("zzzz");
  await expect.element(page.getByText("No matches", { exact: true }).first()).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(field).not.toBeInTheDocument();
});

test("real legacy PPT navigation survives identical byte copies and hide/show; changed bytes replace content", async () => {
  await page.viewport(1440, 900);
  const bytes = legacyPptFixture();
  const view = render(surface(bytes, "slides.ppt"));
  await reading();
  await expect.element(page.getByText("First slide", { exact: true }).last()).toBeVisible();
  await chip("Legacy preview").click();
  await expect
    .element(page.getByText(/Saved text sections; current order and revisions may differ\./))
    .toBeVisible();
  await page.getByRole("button", { name: "Next section", exact: true }).click();
  await expect.element(page.getByText("Second slide Ω", { exact: true }).last()).toBeVisible();
  view.rerender(surface(bytes.slice(), "slides.ppt", false));
  view.rerender(surface(bytes.slice(), "slides.ppt"));
  await expect.element(page.getByText("Second slide Ω", { exact: true }).last()).toBeVisible();
  await expect.element(chip("Legacy preview")).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("button", { name: "Previous section", exact: true }).click();
  await expect.element(page.getByText("First slide", { exact: true }).last()).toBeVisible();
  await page.screenshot({ path: evidence("desktop-slides") });
  view.rerender(surface(new Uint8Array([1, 2]), "broken.docx"));
  await expect.element(page.getByRole("alert")).toHaveTextContent("malformed");
  await expect
    .element(page.getByText("First slide", { exact: true }).last())
    .not.toBeInTheDocument();
});

test("slides move with the arrow keys from the focused reader", async () => {
  await page.viewport(1440, 900);
  render(surface(legacyPptFixture(), "slides.ppt"));
  await reading();
  await expect.element(page.getByText("First slide", { exact: true }).last()).toBeVisible();
  const nextSection = page.getByRole("button", { name: "Next section", exact: true }).element();
  if (!(nextSection instanceof HTMLElement)) throw new Error("Section control is not focusable");
  nextSection.focus();
  await userEvent.keyboard("{ArrowRight}");
  await expect.element(page.getByText("Second slide Ω", { exact: true }).last()).toBeVisible();
  await userEvent.keyboard("{ArrowLeft}");
  await expect.element(page.getByText("First slide", { exact: true }).last()).toBeVisible();
});

test("compact enlarged text keeps slide controls reachable by keyboard", async () => {
  appearance.dark = true;
  appearance.enlarged = true;
  await page.viewport(320, 844);
  render(surface(legacyPptFixture(), "slides.ppt"));
  await reading();
  await expect.element(page.getByText("First slide", { exact: true }).last()).toBeVisible();
  await tabTo("Next section");
  await expect
    .element(page.getByRole("button", { name: "Next section", exact: true }))
    .toHaveFocus();
  await userEvent.keyboard("{Enter}");
  await expect.element(page.getByText("Second slide Ω", { exact: true }).last()).toBeVisible();
  await chip("Legacy preview").click();
  await expect
    .element(page.getByText(/Legacy PowerPoint text sections in saved record order/))
    .toBeVisible();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
  await page.screenshot({ path: evidence("compact-enlarged-slides") });
});
