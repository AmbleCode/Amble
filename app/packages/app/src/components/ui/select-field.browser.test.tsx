import React, { act, useMemo, useState } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { SelectField, type SelectFieldOption } from "./select-field";

vi.mock("react-native-unistyles", async () => {
  const { darkTheme: theme } = await import("@/styles/theme");
  return {
    StyleSheet: {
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

const pageOptions: SelectFieldOption<string>[] = [
  { id: "", value: "", label: "No page" },
  { id: "brief", value: "brief", label: "Launch brief" },
  { id: "notes", value: "notes", label: "Source notes" },
];

const wrapperStyle = { padding: "200px 20px 0", width: 420 };

function Harness() {
  const [value, setValue] = useState("");
  const display = useMemo(
    () => ({ label: pageOptions.find((o) => o.value === value)?.label ?? "" }),
    [value],
  );
  return (
    <div style={wrapperStyle}>
      <SelectField
        label="Page to include"
        value={value}
        selectedDisplay={display}
        placeholder="Choose a page"
        emptyText="No pages"
        options={pageOptions}
        onChange={setValue}
      />
    </div>
  );
}

describe("SelectField desktop popover", () => {
  it("is never visible away from its trigger while it opens", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    await page.viewport(1100, 700);
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRegistriesRoot(container);
    try {
      await act(async () => root.render(<Harness />));
      const trigger = document.querySelector<HTMLElement>(
        '[aria-label="Page to include (No page)"]',
      )!;
      const triggerRect = trigger.getBoundingClientRect();

      // Sample every frame from the click until the panel has settled; a frame in which the
      // panel is painted anywhere but under the trigger is the flash.
      const stray: string[] = [];
      let settled = 0;
      let running = true;
      const sample = () => {
        if (!running) return;
        const panel = document.querySelector<HTMLElement>(
          '[data-testid="combobox-desktop-container"]',
        );
        if (panel) {
          const rect = panel.getBoundingClientRect();
          // The enter fade starts at opacity 0 for 0ms frames; anything meaningfully visible counts.
          const painted = Number(getComputedStyle(panel).opacity) > 0.05;
          const nearTrigger =
            Math.abs(rect.left - triggerRect.left) < 2 && rect.top >= triggerRect.bottom - 2;
          if (painted && !nearTrigger) {
            stray.push(`${Math.round(rect.left)},${Math.round(rect.top)}`);
          } else if (painted) {
            settled += 1;
          }
        }
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);

      await page.getByRole("button", { name: "Page to include (No page)" }).click();
      await expect.element(page.getByText("Launch brief", { exact: true })).toBeVisible();
      await expect.poll(() => settled).toBeGreaterThan(3);
      running = false;

      expect(stray).toEqual([]);
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  });
});
