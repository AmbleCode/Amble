import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { NativeBuildDiagnosticsView } from "./native-build-diagnostics";
import type { NativeBuildDiagnostics } from "@getpaseo/protocol/native-preview-control";
import { darkTheme as captureTheme } from "@/styles/theme";

const fixture = vi.hoisted(() => ({ width: 1280 }));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({
      theme: darkTheme,
      rt: { breakpoint: fixture.width < 500 ? "xs" : "lg" },
    }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      create: (styles: Styles | ((theme: typeof darkTheme) => Styles)) =>
        typeof styles === "function" ? styles(darkTheme) : styles,
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: typeof darkTheme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: typeof darkTheme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(darkTheme),
          ...uniProps?.(darkTheme),
        });
      },
  };
});

const snapshot: NativeBuildDiagnostics = {
  stage: "compiling",
  completedUnits: 3,
  sequence: 2,
  truncated: true,
  issues: [
    {
      severity: "error",
      message: "Unresolved reference.",
      location: {
        path: "src/A-very-long-native-source-file-name-for-preview.kt",
        line: 14,
        column: 6,
      },
    },
    { severity: "warning", message: "The compiler reported a warning." },
  ],
};

test.each([320, 1280])(
  "build issues open admitted source at %i pixels and keep external errors non-interactive",
  async (width) => {
    fixture.width = width;
    await page.viewport(width, 800);
    const previousBodyStyle = document.body.getAttribute("style");
    document.body.style.background = captureTheme.colors.surface0;
    document.body.style.margin = "0";
    const container = document.createElement("div");
    container.style.cssText = `width:100%;padding:16px;box-sizing:border-box;min-height:100vh;background:${captureTheme.colors.surface0}`;
    document.body.append(container);
    const root = createRoot(container);
    const openSource = vi.fn();
    try {
      await act(async () =>
        root.render(<NativeBuildDiagnosticsView snapshot={snapshot} onOpenSource={openSource} />),
      );
      await expect.element(page.getByText("Compiling · 3 compile steps observed")).toBeVisible();
      await page.getByRole("button", { name: "Build issues" }).click();
      await expect.element(page.getByText("Error: Unresolved reference.")).toBeVisible();
      await page.getByRole("button", { name: /^Open source src\// }).click();
      expect(openSource).toHaveBeenCalledWith({
        path: snapshot.issues[0]!.location!.path,
        lineStart: 14,
        columnStart: 6,
      });
      expect(container.querySelectorAll("button")).toHaveLength(2);
      expect(container.scrollWidth).toBeLessThanOrEqual(width);
      if (width === 320)
        for (const button of container.querySelectorAll("button"))
          expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(40);
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      // Vitest resolves custom paths from dirname(testPath), verified in its screenshot provider.
      await page.screenshot({
        path: `../../../../../../../output/capmac-build-workflows/diagnostics/build-issues-dark-${width}.png`,
      });
      await expect
        .element(
          page.getByText(
            "Some build observations were omitted because the diagnostic limit was reached.",
          ),
        )
        .toBeVisible();
      await page.getByRole("button", { name: "Build issues" }).click();
      expect(container.textContent).not.toContain("Unresolved reference");
    } finally {
      await act(async () => root.unmount());
      container.remove();
      if (previousBodyStyle === null) document.body.removeAttribute("style");
      else document.body.setAttribute("style", previousBodyStyle);
    }
  },
);
