import React, { act, useState } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { BotsPageConflictReview, type BotsPageConflictPorts } from "./conflict-review";
import type { Page } from "../model";
import { CONTROL_HEIGHTS, resolveLayoutValue } from "@/components/ui/control-geometry";
import type { BotPage } from "@getpaseo/protocol/bot-pages";

const appearance = vi.hoisted(() => ({ mode: "light" }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => (key === "common.actions.close" ? "Close" : key) }),
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const { StyleSheet: nativeStyles } = await import("react-native");
  const current = () => (appearance.mode === "dark" ? darkTheme : lightTheme);
  type Palette = ReturnType<typeof current>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      ...nativeStyles,
      create: (styles: Record<string, unknown> | ((theme: Palette) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: Palette, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: Palette, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current(), { breakpoint: "md" }),
          ...uniProps?.(current(), { breakpoint: "md" }),
        });
      },
  };
});
const source: Page = {
  id: "page",
  spaceId: "local-space",
  parentId: null,
  title: "Unshared device edits",
  content: "Keep this device draft before replacing it.",
  revision: 4,
  updatedAt: 1,
  sharedBase: {
    serverId: "host",
    spaceId: "remote-space",
    title: "Base",
    content: "Original",
    parentId: null,
    revision: 1,
  },
};
const remote: BotPage = {
  id: "page",
  spaceId: "remote-space",
  parentId: null,
  title: "New computer title",
  content: "A separately edited computer version.",
  revision: 2,
  updatedAt: 2,
  source: null,
};
test.each([
  [1440, "light"],
  [390, "dark"],
  [320, "dark"],
] as const)(
  "actual page comparison precedes destructive loading and retains recovery at %ipx %s",
  async (width, mode) => {
    appearance.mode = mode;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 900);
    let fail = true;
    const loadReviewed = vi.fn(async (_page: Page, _revision: number) => {
      if (fail) throw Error("DOTS_PAGE_CONFLICT");
    });
    const readPage = vi.fn(async () => remote);
    const exportDraft = vi.fn(async () => undefined);
    const confirm = vi.fn(async () => true);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRegistriesRoot(container);
    function Fixture() {
      const [visible, setVisible] = useState(true);
      const [ports] = useState<BotsPageConflictPorts>(() => ({
        readPage,
        loadReviewed,
        exportDraft,
        current: (local) => local.id === source.id && local.revision === source.revision,
      }));
      const [close] = useState(() => () => setVisible(false));
      return (
        <BotsPageConflictReview
          visible={visible}
          page={source}
          ports={ports}
          confirm={confirm}
          onClose={close}
        />
      );
    }
    const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
    try {
      await act(async () => root.render(<Fixture />));
      await expect
        .element(page.getByText("Keep this device draft before replacing it.", { exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByText("A separately edited computer version.", { exact: true }))
        .toBeVisible();
      const load = page.getByRole("button", {
        name: "Load reviewed computer version",
        exact: true,
      });
      await expect.element(load).toBeEnabled();
      const cancelHeight = page
        .getByRole("button", { name: "Cancel", exact: true })
        .element()
        .getBoundingClientRect().height;
      // Same footer sizing as the specialist dialog: outline secondary is compact, primary is full size.
      // Control heights are touch-sized below the md breakpoint (600px) and pointer-sized above.
      expect(cancelHeight).toBe(
        resolveLayoutValue(CONTROL_HEIGHTS.sm, { compactLayout: width < 600 }),
      );
      expect(load.element().getBoundingClientRect().height).toBeGreaterThan(cancelHeight);
      expect(loadReviewed).not.toHaveBeenCalled();
      expect(confirm).not.toHaveBeenCalled();
      await expect
        .poll(() => {
          const rect = load.element().getBoundingClientRect();
          return (
            rect.top >= 0 &&
            rect.bottom <= innerHeight + 1 &&
            rect.left >= 0 &&
            rect.right <= innerWidth + 1
          );
        })
        .toBe(true);
      await click("Download device draft");
      expect(exportDraft).toHaveBeenCalledWith(source);
      await page.screenshot({
        path: `../../../../../../../output/bot-parity-team-20261019/learning/conflict-review-${width}-${mode}.png`,
      });
      await load.click();
      expect(confirm).toHaveBeenCalledOnce();
      await expect.element(page.getByRole("alert")).toHaveTextContent("DOTS_PAGE_CONFLICT");
      await expect.element(load).toBeDisabled();
      await click("Download preserved device draft");
      expect(exportDraft).toHaveBeenLastCalledWith(source);
      expect(loadReviewed).toHaveBeenCalledWith(source, 2);
      fail = false;
      await click("Refresh comparison");
      await expect.element(load).toBeEnabled();
      await load.click();
      await expect.poll(() => load.query()).toBeNull();
      expect(loadReviewed).toHaveBeenCalledTimes(2);
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);
