/// <reference types="vite/client" />
import React, { act } from "react";
import { cleanup } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { darkTheme, lightTheme } from "@/styles/theme";
import { page, userEvent } from "vitest/browser";

const fixture = vi.hoisted(() => ({ mode: "light" as "light" | "dark" }));
vi.mock("react-native-unistyles", async (original) => {
  const actual = await original<typeof import("react-native-unistyles")>();
  const themes = await import("@/styles/theme");
  return {
    ...actual,
    StyleSheet: {
      create: (factory: (theme: typeof lightTheme | typeof darkTheme) => unknown) =>
        new Proxy(
          {},
          {
            get: (_target, key) =>
              Reflect.get(
                factory(fixture.mode === "light" ? themes.lightTheme : themes.darkTheme) as object,
                key,
              ),
          },
        ),
    },
  };
});

import { Button } from "./button";
import { useIconButtonChromeStyle } from "./icon-button-chrome";
import { Pressable } from "react-native";
import html from "../../../public/index.html?raw";

function IconAction() {
  const style = useIconButtonChromeStyle({ size: "large" });
  return <Pressable accessibilityRole="button" accessibilityLabel="Icon action" style={style} />;
}

afterEach(cleanup);
beforeAll(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));

for (const mode of ["light", "dark"] as const) {
  test(`pointer click has no ring and Tab shows the ${mode} keyboard ring`, async () => {
    fixture.mode = mode;
    const view = render(
      <>
        <Button>Previous</Button>
        <Button>Continue</Button>
      </>,
    );
    const button = view.getByRole("button", { name: "Continue" });
    await page.getByRole("button", { name: "Continue" }).click();
    expect(document.activeElement).toBe(button);
    expect(button.matches(":focus-visible")).toBe(false);
    expect(getComputedStyle(button).outlineWidth).toBe("0px");
    await page.getByRole("button", { name: "Previous" }).click();
    await act(async () => userEvent.keyboard("{Tab}"));
    expect(document.activeElement).toBe(button);
    expect(button.matches(":focus-visible")).toBe(true);
    expect(getComputedStyle(button).outlineWidth).toBe("2px");
    expect(getComputedStyle(button).outlineOffset).toBe("2px");
  });

  test(`button focus uses the ${mode} ring and preserves callbacks`, async () => {
    fixture.mode = mode;
    const onFocus = vi.fn();
    const onBlur = vi.fn();
    const view = render(
      <Button onFocus={onFocus} onBlur={onBlur}>
        Continue
      </Button>,
    );
    const button = view.getByRole("button", { name: "Continue" });
    await act(async () => button.focus());
    expect(onFocus).toHaveBeenCalledOnce();
    const palette = mode === "light" ? lightTheme : darkTheme;
    const probe = document.createElement("div");
    probe.style.color = palette.colors.ring;
    document.body.append(probe);
    expect(getComputedStyle(button).outlineColor).toBe(getComputedStyle(probe).color);
    expect(getComputedStyle(button).outlineWidth).toBe("2px");
    expect(getComputedStyle(button).outlineOffset).toBe("2px");
    await act(async () => button.blur());
    expect(onBlur).toHaveBeenCalledOnce();
    expect(getComputedStyle(button).outlineWidth).toBe("0px");
    probe.remove();
  });

  test(`icon action retains the global ${mode} keyboard outline`, async () => {
    fixture.mode = mode;
    const stylesheet = document.createElement("style");
    stylesheet.textContent =
      html.match(/:where\(\s*a\[href\][^{}]*\):focus-visible\s*\{[^}]+\}/)?.[0] ?? "";
    // An empty match would leave the browser's own 1px default ring and hide a real regression.
    expect(stylesheet.textContent).toContain("outline: 2px solid");
    document.head.append(stylesheet);
    const palette = mode === "light" ? lightTheme : darkTheme;
    document.documentElement.style.setProperty("--colors-ring", palette.colors.ring);
    try {
      const view = render(<IconAction />);
      const button = view.getByRole("button", { name: "Icon action" });
      button.focus();
      expect(button.matches(":focus-visible")).toBe(true);
      expect(getComputedStyle(button).outlineWidth).toBe("2px");
      // Icon buttons sit in rows that clip overflow, so their ring is inset inside the frame.
      expect(getComputedStyle(button).outlineOffset).toBe("-2px");
      expect(getComputedStyle(button).outlineColor).toBe(
        mode === "light" ? "rgb(50, 107, 158)" : "rgb(145, 190, 232)",
      );
    } finally {
      stylesheet.remove();
      document.documentElement.style.removeProperty("--colors-ring");
    }
  });
}
