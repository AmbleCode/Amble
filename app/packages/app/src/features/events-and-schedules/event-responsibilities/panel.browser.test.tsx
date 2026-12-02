import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { EventResponsibilityPanel } from "./panel";

vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  type Styles = Record<string, unknown>;
  return {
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

test.each([390, 1120])(
  "real themed responsibility review and unknown result at %ipx",
  async (width) => {
    await page.viewport(width, 900);
    const container = document.createElement("div");
    container.style.width = `${width}px`;
    document.body.append(container);
    const root = createRoot(container);
    const onStart = vi.fn(async () => {
      throw new Error("private-source-content");
    });
    const onEnabled = vi.fn(async () => undefined);
    const props = {
      scopeKey: "host/project/workspace/test",
      projectLabel: "A long project name for a local workspace",
      scriptLabel: "test",
      enabled: true,
      availability: "listening" as const,
      proposals: [{ id: "actual-proposal", exitCode: 1, state: "review" as const }],
      onStart,
      onEnabled,
    };
    try {
      await act(async () => root.render(<EventResponsibilityPanel {...props} />));
      await expect.element(page.getByRole("button", { name: "Start repair" })).toBeVisible();
      expect(container.textContent).toContain("Nothing runs until");
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `../../../../../../../output/docs-research-implementation-20261008/event-responsibilities/review-${width}.png`,
        fullPage: true,
      });
      await page.getByRole("button", { name: "Start repair" }).click();
      await expect.element(page.getByRole("alert")).toBeVisible();
      expect(container.textContent).not.toContain("private-source-content");
      expect(onStart).toHaveBeenCalledTimes(1);
      await page.screenshot({
        path: `../../../../../../../output/docs-research-implementation-20261008/event-responsibilities/error-${width}.png`,
        fullPage: true,
      });
      await act(async () =>
        root.render(<EventResponsibilityPanel {...props} availability="offline" proposals={[]} />),
      );
      await expect
        .element(page.getByText("Source unavailable. Missed runs are unknown."))
        .toBeVisible();
      await act(async () => root.render(<EventResponsibilityPanel {...props} enabled={false} />));
      await expect.element(page.getByRole("button", { name: "Start repair" })).toBeDisabled();
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  },
);

test("pending Start prevents duplicate submission and a late failure cannot update another scope", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  let rejectStart: (error: Error) => void = () => undefined;
  const onStart = vi.fn(
    () =>
      new Promise<void>((_resolve, reject) => {
        rejectStart = reject;
      }),
  );
  const props = {
    scopeKey: "scope-a",
    projectLabel: "Project A",
    scriptLabel: "test",
    enabled: true,
    availability: "listening" as const,
    proposals: [{ id: "proposal-a", exitCode: 1, state: "review" as const }],
    onStart,
    onEnabled: async () => undefined,
  };
  try {
    await act(async () => root.render(<EventResponsibilityPanel {...props} />));
    await page.getByRole("button", { name: "Start repair" }).click();
    await expect.element(page.getByRole("button", { name: "Start repair" })).toBeDisabled();
    expect(onStart).toHaveBeenCalledTimes(1);
    await act(async () =>
      root.render(
        <EventResponsibilityPanel
          {...props}
          scopeKey="scope-b"
          projectLabel="Project B"
          proposals={[]}
        />,
      ),
    );
    await act(async () => rejectStart(new Error("old private source")));
    expect(container.textContent).toContain("Project B");
    expect(container.textContent).not.toContain("The result is unknown");
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});
