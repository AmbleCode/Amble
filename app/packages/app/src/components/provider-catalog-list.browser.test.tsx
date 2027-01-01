import React from "react";
import { cleanup, fireEvent } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { darkTheme, type Theme } from "@/styles/theme";
import { ProviderCatalogList } from "./provider-catalog-list";
import { AdaptiveModalSheet } from "./adaptive-modal-sheet";
import { buildAcpProviderConfigPatch } from "@/hooks/use-acp-provider-catalog";

const state = vi.hoisted(() => ({
  entries: [] as ProviderSnapshotEntry[],
  theme: "dark",
  fontScale: 1,
}));
vi.mock("@/constants/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/platform")>()),
  getIsElectron: () => true,
}));
const frameStyles: Record<number, React.CSSProperties> = {
  390: { width: 390, background: "#1b1f21" },
  960: { width: 960, background: "#1b1f21" },
};
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({ entries: state.entries }),
}));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: vi.fn() }));
vi.mock("react-i18next", async () => {
  const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
  return {
    useTranslation: () => ({
      t: (key: string, values: Record<string, string> = {}) => {
        let value: unknown = en;
        for (const part of key.split(".")) {
          if (typeof value !== "object" || value === null) throw new Error(key);
          value = (value as Record<string, unknown>)[part];
        }
        if (typeof value !== "string") throw new Error(key);
        return value.replace(/{{(\w+)}}/g, (_, name: string) => values[name] ?? name);
      },
    }),
  };
});
// Render the shipped catalog SVG asset through the browser. The workspace's
// default SVG stub renders nothing; this does not qualify the native SVG bridge.
vi.mock("react-native-svg", () => ({
  SvgXml: ({ xml, width, height }: { xml: string; width: number; height: number }) => {
    const style = React.useMemo(
      () => ({ width, height, color: darkTheme.colors.foreground }),
      [width, height],
    );
    const html = React.useMemo(
      () => ({ __html: xml.replace("<svg ", '<svg style="width:100%;height:100%" ') }),
      [xml],
    );
    return <span style={style} dangerouslySetInnerHTML={html} />;
  },
}));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = state.theme === "light" ? lightTheme : darkTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, value]) => [key, value * state.fontScale]),
      ),
    } as Theme;
  };
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    StyleSheet: {
      create: (styles: object | ((value: Theme) => object)) =>
        new Proxy(
          {},
          {
            get: (_target, key) =>
              Reflect.get(typeof styles === "function" ? styles(current()) : styles, key),
          },
        ),
    },
    withUnistyles: (Component: React.ElementType) => Component,
    UnistylesRuntime: { themeName: "dark", setTheme: () => {} },
  };
});
beforeEach(() => vi.stubGlobal("React", React));
afterEach(() => {
  cleanup();
  state.entries = [];
  state.theme = "dark";
  state.fontScale = 1;
  vi.unstubAllGlobals();
});

test.each([390, 960])(
  "catalog entry is searchable and adds the ACP profile at %ipx",
  async (width) => {
    await page.viewport(width, 760);
    const onInstall = vi.fn();
    const frameStyle = frameStyles[width];
    const view = render(
      <div style={frameStyle}>
        <ProviderCatalogList serverId="host" installingProviderId={null} onInstall={onInstall} />
      </div>,
    );
    fireEvent.change(view.getByTestId("provider-catalog-search"), {
      target: { value: "Auggie CLI" },
    });
    expect(view.getByText("Auggie CLI")).toBeVisible();
    expect(onInstall).not.toHaveBeenCalled();
    const add = view.getByTestId("install-provider-auggie");
    expect(add).toBeVisible();
    expect(add.getBoundingClientRect().right).toBeLessThanOrEqual(width + 1);
    expect(view.container.scrollWidth).toBeLessThanOrEqual(width + 1);
    await page.screenshot({
      path: `../../../.vitest-screenshots/auggie-catalog-${width}.png`,
      element: view.container,
    });
    fireEvent.click(add);
    expect(onInstall).toHaveBeenCalledOnce();
    expect(
      buildAcpProviderConfigPatch(onInstall.mock.calls[0]![0]).providers?.["auggie"],
    ).toMatchObject({
      extends: "acp",
      command: ["npx", "-y", "@augmentcode/auggie@0.36.0", "--acp"],
    });

    state.entries = [
      { provider: "auggie", enabled: true, status: "ready" } as ProviderSnapshotEntry,
    ];
    view.rerender(
      <ProviderCatalogList
        serverId="host"
        installingProviderId={null}
        onInstall={onInstall}
        search="Auggie CLI"
      />,
    );
    expect(view.queryByTestId("install-provider-auggie")).toBeNull();
    expect(onInstall).toHaveBeenCalledOnce();
  },
);

const catalogueModalHeader = { title: "Browse agent catalog" };
const keepCatalogueOpen = () => {};

for (const theme of ["light", "dark"] as const) {
  for (const cardWidth of [337, 700]) {
    test(`audit catalogue names and actions remain readable in real ${theme} ${cardWidth}px modal`, async () => {
      state.theme = theme;
      state.fontScale = cardWidth === 337 ? 1.5 : 1;
      await page.viewport(cardWidth === 337 ? 391 : 1202, 801);
      const onInstall = vi.fn();
      const view = render(
        <AdaptiveModalSheet
          webOverlay
          visible
          onClose={keepCatalogueOpen}
          header={catalogueModalHeader}
          desktopMaxWidth={cardWidth}
          testID="audit-catalogue-modal"
        >
          <ProviderCatalogList serverId="host" installingProviderId={null} onInstall={onInstall} />
        </AdaptiveModalSheet>,
      );
      const dialog = view.getByRole("dialog");
      await expect
        .poll(() => dialog.getBoundingClientRect().width)
        .toBeLessThanOrEqual(cardWidth + 1);
      fireEvent.change(view.getByTestId("provider-catalog-search"), {
        target: { value: "Auggie CLI" },
      });
      const title = view.getByText("Auggie CLI");
      await expect
        .poll(() => {
          const range = document.createRange();
          range.selectNodeContents(title);
          return range.getBoundingClientRect().right <= title.getBoundingClientRect().right + 1;
        })
        .toBe(true);
      expect(view.getByText("0.36.0")).toBeVisible();
      expect(view.getByRole("link", { name: "Auggie CLI install instructions" })).toBeVisible();
      const add = view.getByTestId("install-provider-auggie");
      expect(add.getBoundingClientRect().right).toBeLessThanOrEqual(
        dialog.getBoundingClientRect().right,
      );
      expect(onInstall).not.toHaveBeenCalled();
      await page.screenshot({
        path: `../../../../../output/guided-ui-receiving-20261011/catalogue-${theme}-${cardWidth}.png`,
        element: dialog,
      });
      fireEvent.click(add);
      expect(onInstall).toHaveBeenCalledOnce();
      view.rerender(
        <AdaptiveModalSheet
          webOverlay
          visible
          onClose={keepCatalogueOpen}
          header={catalogueModalHeader}
          desktopMaxWidth={cardWidth}
        >
          <ProviderCatalogList
            serverId="host"
            installingProviderId="auggie"
            onInstall={onInstall}
            search="Auggie CLI"
          />
        </AdaptiveModalSheet>,
      );
      expect(view.getByTestId("install-provider-auggie")).toBeDisabled();
      fireEvent.click(view.getByTestId("install-provider-auggie"));
      expect(onInstall).toHaveBeenCalledOnce();
    });
  }
}
