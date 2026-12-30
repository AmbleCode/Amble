import React, { act, useCallback, useRef, useState } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { View } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { Combobox, ComboboxItem, type ComboboxOption, type ComboboxProps } from "./combobox";

vi.mock("react-native-unistyles", async () => {
  const { darkTheme: theme } = await import("@/styles/theme");
  return {
    StyleSheet: {
      absoluteFill: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: unknown) => (typeof styles === "function" ? styles(theme) : styles),
    },
    useUnistyles: () => ({ theme, rt: { breakpoint: "md" } }),
    withUnistyles: (Component: React.ElementType) => (props: Record<string, unknown>) =>
      React.createElement(Component, {
        ...(typeof props.uniProps === "function"
          ? props.uniProps(theme, { breakpoint: "md" })
          : {}),
        ...props,
      }),
  };
});
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const options: ComboboxOption[] = Array.from({ length: 5000 }, (_, index) => ({
  id: `option-${index}`,
  label: `Option ${index.toString().padStart(4, "0")}`,
  description:
    index % 2 ? "A long catalog description with a saved source and model name" : undefined,
}));

const belowAnchorStyle = { width: 280, marginTop: 30, marginLeft: 20 };
const aboveAnchorStyle = { width: 280, marginTop: 450, marginLeft: 20 };
const shortRowStyle = { minHeight: 36 };
const tallRowStyle = { minHeight: 54 };
const renderCatalogOption: NonNullable<ComboboxProps["renderOption"]> = ({
  option,
  selected,
  active,
  onPress,
}) => (
  <View style={option.description ? tallRowStyle : shortRowStyle}>
    <ComboboxItem
      label={option.label}
      description={option.description}
      selected={selected}
      active={active}
      onPress={onPress}
    />
  </View>
);

function Harness({ above = false, initial = "option-0" }: { above?: boolean; initial?: string }) {
  const anchorRef = useRef<View>(null);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(initial);
  const openCatalog = useCallback(() => setOpen(true), []);
  return (
    <>
      <View ref={anchorRef} style={above ? aboveAnchorStyle : belowAnchorStyle}>
        <button type="button" data-testid="open-catalog" onClick={openCatalog}>
          Choose a model
        </button>
      </View>
      <output data-testid="selection">{value}</output>
      <Combobox
        options={options}
        value={value}
        onSelect={setValue}
        anchorRef={anchorRef}
        open={open}
        onOpenChange={setOpen}
        compactMode="popover"
        searchable
        searchPlaceholder="Search catalog"
        optionsPosition={above ? "above-search" : "below-search"}
        renderOption={renderCatalogOption}
      />
    </>
  );
}

describe("large generic Combobox catalogs", () => {
  it.each([390, 1100])("windows rows and reveals keyboard wrap at %spx", async (width) => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    await page.viewport(width, 850);
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRegistriesRoot(container);
    try {
      await act(async () => root.render(<Harness />));
      await page.getByTestId("open-catalog").click();
      await expect
        .element(page.getByRole("option", { name: "Option 0000", exact: true }))
        .toBeVisible();
      const countRows = () =>
        document.querySelectorAll('[data-testid="combobox-virtualized-options"] [role="option"]')
          .length;
      await expect.poll(countRows).toBeLessThan(150);
      const search = page.getByPlaceholder("Search catalog");
      await search.click();
      await search.fill("");
      await act(async () => {
        document.activeElement?.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }),
        );
      });
      await expect
        .element(page.getByRole("option", { name: "Option 4999", exact: true }))
        .toBeVisible();
      await expect.poll(countRows).toBeLessThan(150);
      await page.screenshot({ path: `.vitest-screenshots/freeze-combobox-${width}.png` });
      await page.getByRole("option", { name: "Option 4999", exact: true }).click();
      await expect.element(page.getByTestId("selection")).toHaveTextContent("option-4999");
      await page.getByTestId("open-catalog").click();
      await page.getByPlaceholder("Search catalog").fill("no matching model");
      await expect.element(page.getByTestId("combobox-empty-text")).toBeVisible();
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  });

  it("keeps above-search ordering and selection through windowing", async () => {
    await page.viewport(1100, 850);
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRegistriesRoot(container);
    try {
      await act(async () => root.render(<Harness above />));
      await page.getByTestId("open-catalog").click();
      await expect
        .element(page.getByRole("option", { name: "Option 0000", exact: true }))
        .toBeVisible();
      await page.getByPlaceholder("Search catalog").fill("Option 4321");
      await page.getByRole("option", { name: "Option 4321", exact: true }).click();
      await expect.element(page.getByTestId("selection")).toHaveTextContent("option-4321");
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  });

  it("reveals a far selected option and keeps both list edges reachable", async () => {
    await page.viewport(1100, 850);
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRegistriesRoot(container);
    try {
      await act(async () => root.render(<Harness initial="option-3000" />));
      await page.getByTestId("open-catalog").click();
      await expect
        .element(page.getByRole("option", { name: "Option 3000", exact: true }))
        .toBeVisible();
      const countRows = () =>
        document.querySelectorAll('[data-testid="combobox-virtualized-options"] [role="option"]')
          .length;
      await expect.poll(countRows).toBeLessThan(300);
      const list = document.querySelector<HTMLElement>(
        '[data-testid="combobox-virtualized-options"]',
      );
      await act(async () => {
        list?.scrollTo({ top: 0 });
      });
      await expect
        .poll(() =>
          document
            .querySelector('[data-testid="combobox-virtualized-options"] [role="option"]')
            ?.getAttribute("aria-label"),
        )
        .toMatch(/^Option [23][0-9]{3}$/);
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  });
});
