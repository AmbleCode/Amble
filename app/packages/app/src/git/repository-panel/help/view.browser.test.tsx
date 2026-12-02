import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { RepositoryHelp } from "./view";
import { en } from "@/features/navigation/i18n-overlay/locales/en";
import { withWorkspaceChrome } from "@/i18n/resources/workspace-chrome";

const fixture = vi.hoisted(() => ({ mode: "dark" }));
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("@/utils/open-external-url", () => ({
  openExternalUrl: vi.fn().mockResolvedValue(undefined),
}));
// i18next attaches `workspaceChrome` at init; the plain `en` bundle does not carry it.
const resources = withWorkspaceChrome(en, "en");
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) =>
      key
        .split(".")
        .reduce<unknown>(
          (value, part) =>
            value && typeof value === "object"
              ? (value as Record<string, unknown>)[part]
              : undefined,
          resources,
        ) ?? key,
  }),
}));
// Actual Amble palettes and RN-web controls. This does not qualify native Unistyles/device rendering.
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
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
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

let root: Root;
let container: HTMLDivElement;
const close = vi.fn();
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  close.mockClear();
  container = document.createElement("div");
  Object.assign(container.style, {
    display: "flex",
    flexDirection: "column",
    height: "800px",
    width: "100%",
  });
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  document.body.style.background = "";
  vi.unstubAllGlobals();
});
async function render(mode: string, width: number) {
  fixture.mode = mode;
  await page.viewport(width, 900);
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  document.body.style.background = (mode === "dark" ? darkTheme : lightTheme).colors.surface0;
  await act(async () =>
    root.render(
      <RepositoryHelp
        onClose={close}
        projectName="AmbleCode — a project name long enough to wrap in a compact workspace"
      />,
    ),
  );
  await expect.element(page.getByTestId("repository-help-search")).toBeVisible();
}
function noHorizontalOverflow() {
  for (const element of container.querySelectorAll<HTMLElement>("*")) {
    if (!(element instanceof HTMLElement)) continue;
    expect(
      element.scrollWidth - element.clientWidth,
      element.outerHTML.slice(0, 150),
    ).toBeLessThanOrEqual(1);
  }
}

for (const mode of ["dark", "light"]) {
  for (const width of [1024, 390, 320]) {
    test(`native Git help ${mode} ${width}: discover, read and return`, async () => {
      await render(mode, width);
      const input = container.querySelector<HTMLElement>('[data-testid="repository-help-search"]')!;
      const field = input.parentElement!;
      const header = field.parentElement!;
      const hint = header.lastElementChild!;
      const topics = container.querySelector<HTMLElement>(
        '[data-testid="repository-help-topics"]',
      )!;
      expect(field.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        hint.getBoundingClientRect().top,
      );
      expect(hint.getBoundingClientRect().bottom).toBeLessThan(
        header.getBoundingClientRect().bottom,
      );
      expect(header.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        topics.getBoundingClientRect().top,
      );
      console.log("help-header-geometry", {
        mode,
        width,
        fieldBottom: field.getBoundingClientRect().bottom,
        hintTop: hint.getBoundingClientRect().top,
        hintBottom: hint.getBoundingClientRect().bottom,
        headerBottom: header.getBoundingClientRect().bottom,
        topicsTop: topics.getBoundingClientRect().top,
      });
      noHorizontalOverflow();
      await page.screenshot({
        path: `.vitest-screenshots/repository-help-header-${mode}-${width}.png`,
      });
      await page.getByTestId("repository-help-topic-start").click();
      await expect
        .element(page.getByTestId("repository-help-article"))
        .toHaveTextContent("opens with Changes and keeps History, Worktrees and Pull request");
      await expect
        .element(page.getByTestId("repository-help-article"))
        .toHaveTextContent("Current branch selector");
      await expect
        .element(page.getByTestId("repository-help-article"))
        .not.toHaveTextContent("History, Branches");
      noHorizontalOverflow();
      await page.screenshot({
        path: `.vitest-screenshots/repository-help-start-${mode}-${width}.png`,
      });
      if (width < 640) await page.getByTestId("repository-help-all-topics").click();
      await page.getByTestId("repository-help-search").fill("rebase");
      await expect.element(page.getByTestId("repository-help-topic-rebase")).toBeVisible();
      await page.getByTestId("repository-help-topic-rebase").click();
      await expect
        .element(page.getByTestId("repository-help-article"))
        .toHaveTextContent("Rebase onto a newer base");
      await expect
        .element(page.getByTestId("repository-help-commands"))
        .toHaveTextContent("git rebase --abort");
      noHorizontalOverflow();
      await page.screenshot();
      if (width < 640) {
        await expect.element(page.getByTestId("repository-help-topics")).not.toBeInTheDocument();
        await page.getByTestId("repository-help-all-topics").click();
        await expect.element(page.getByTestId("repository-help-topic-rebase")).toBeVisible();
        await expect.element(page.getByTestId("repository-help-search")).toHaveValue("rebase");
      }
      await page.getByTestId("repository-help-search").fill("zzno-match");
      await expect.element(page.getByText(en.panels.repository.help.noResults)).toBeVisible();
      await page.getByTestId("repository-help-close").click();
      expect(close).toHaveBeenCalledOnce();
    });
  }
}
test("help topic navigation works from the keyboard", async () => {
  await render("dark", 1024);
  const row = container.querySelector<HTMLElement>('[data-testid="repository-help-topic-merge"]')!;
  await act(async () => row.focus());
  await userEvent.keyboard("{Enter}");
  await expect
    .element(page.getByTestId("repository-help-article"))
    .toHaveTextContent("Merge branches");
  await expect
    .element(page.getByTestId("repository-help-commands"))
    .toHaveTextContent("git merge --continue");
});
