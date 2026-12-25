import React, { createElement, type ElementType } from "react";
import { cleanup } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { ProjectAiDocuments } from "./panel";
import type { DocumentClient } from "./discovery";
import { i18n } from "@/i18n/i18next";
import { RetainedPanel } from "@/components/retained-panel";

const fixture = vi.hoisted(() => ({
  width: 1280,
  dark: true,
  scale: 1,
  modified: false,
  flush: vi.fn(),
  confirm: vi.fn(),
  resume: vi.fn(),
}));
vi.mock(
  "@/features/navigation/migration-compatibility",
  async () => import("../../navigation/migration-compatibility/discovery"),
);
vi.mock("@/hooks/use-app-visible", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useAppActivelyVisible: () => true,
}));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.width < 700,
}));
vi.mock("@/constants/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/platform")>()),
  getIsElectron: () => true,
}));
vi.mock("@/file-pane", async () => {
  const { usePaneContext } = await import("@/panels/pane-context");
  return {
    FilePane: ({
      serverId,
      workspaceRoot,
      location,
    }: {
      serverId: string;
      workspaceRoot: string;
      location: { path: string };
    }) => {
      const scope = usePaneContext();
      return (
        <div data-testid="shared-file-pane">
          {JSON.stringify({
            serverId,
            workspaceRoot,
            location,
            paneServer: scope.workspace.serverId,
          })}
        </div>
      );
    },
  };
});
vi.mock("@/file-pane/editor", () => ({ flushFileDraftPersistence: fixture.flush }));
vi.mock("@/panels/panel-instance-attributes", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getPanelInstanceAttributes: () => ({
    modified: fixture.modified,
    suspendPendingSave: () => fixture.resume,
  }),
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: fixture.confirm }));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const current = () => {
    const theme = fixture.dark ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, value]) => [key, value * fixture.scale]),
      ),
    } as typeof theme;
  };
  return {
    StyleSheet: {
      ...NativeStyleSheet,
      create: (styles: object | ((theme: ReturnType<typeof current>) => object)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (typeof styles === "function" ? styles(current()) : styles)[key as keyof object],
          },
        ),
    },
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light", getTheme: current, setTheme: () => undefined },
    withUnistyles: (
      Component: ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

const documents = [
  "AGENTS.md",
  "claude.md",
  "packages/mobile/AGENTS.md",
  ".claude/skills/a-long-project-specific-review-workflow/SKILL.md",
];
// The surface is a flex item of the retained panel, where auto margins would size it to its
// content instead of the panel; it takes the panel's width like a settings page column does.
const SURFACE = {
  width: "100%",
  boxSizing: "border-box",
  maxWidth: 720,
  margin: "auto",
  padding: 16,
} as const;
const SURFACE_STYLES = {
  dark: { ...SURFACE, background: "#141619" },
  light: { ...SURFACE, background: "#ffffff" },
};
// The space between the search field and the list card under it.
function searchToCardGap() {
  // The test id is on the text input; its parent draws the field's border.
  const field = page.getByTestId("ai-documents-search").element().parentElement!;
  const card = page.getByTestId("ai-documents-list").element().parentElement!;
  return card.getBoundingClientRect().top - field.getBoundingClientRect().bottom;
}
function clientFixture(paths = documents) {
  const client: DocumentClient = {
    listDirectory: vi.fn().mockResolvedValue({ path: ".", entries: [] }),
    searchFiles: vi.fn().mockResolvedValue({
      results: paths.map((path) => ({ path })),
      scanned: 10,
      skipped: 0,
      truncated: false,
    }),
  };
  return client;
}
function mount(client = clientFixture()) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const props = {
    serverId: "computer-a",
    projectId: "project-a",
    cwd: "/project-a",
    projectName: "A project with a long name",
    client,
    online: true,
  };
  const surfaceStyle = fixture.dark ? SURFACE_STYLES.dark : SURFACE_STYLES.light;
  const draw = (next = props, active = true) => (
    <QueryClientProvider client={cache}>
      <RetainedPanel active={active}>
        <div data-testid="documents-surface" style={surfaceStyle}>
          <ProjectAiDocuments {...next} />
        </div>
      </RetainedPanel>
    </QueryClientProvider>
  );
  const view = render(draw());
  return { view, draw, props };
}
beforeEach(async () => {
  await i18n.changeLanguage("en");
  fixture.flush.mockResolvedValue(undefined);
  fixture.confirm.mockResolvedValue(false);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  fixture.width = 1280;
  fixture.dark = true;
  fixture.scale = 1;
  fixture.modified = false;
});

test.each([
  [1280, true, 1],
  [320, false, 1.5],
] as const)(
  "AI documents fit %spx, search paths and open the scoped shared editor",
  async (width, dark, scale) => {
    fixture.width = width;
    fixture.dark = dark;
    fixture.scale = scale;
    await page.viewport(width, 900);
    mount();
    await expect
      .element(page.getByRole("button", { name: "Edit AGENTS.md", exact: true }))
      .toBeVisible();
    expect(searchToCardGap()).toBe(12);
    await page.getByTestId("ai-documents-search").fill("no such document");
    await expect.element(page.getByText("No matching AI documents.")).toBeVisible();
    expect(searchToCardGap()).toBe(12);
    await page.getByTestId("ai-documents-search").fill("mobile");
    await expect
      .element(page.getByRole("button", { name: "Edit AGENTS.md", exact: true }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "Edit packages/mobile/AGENTS.md", exact: true }))
      .toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    // The search field and the result list must not touch.
    expect(
      page.getByTestId("ai-documents-list").element().parentElement!.getBoundingClientRect().top -
        page.getByTestId("ai-documents-search").element().getBoundingClientRect().bottom,
    ).toBeGreaterThanOrEqual(6);
    await page.screenshot({
      path: `../../../../../../../output/project-ai-documents-20261017/list-${width}.png`,
    });
    await page.getByRole("button", { name: "Edit packages/mobile/AGENTS.md", exact: true }).click();
    await expect
      .element(page.getByTestId("shared-file-pane"))
      .toHaveTextContent('"workspaceRoot":"/project-a"');
    await expect
      .element(page.getByTestId("shared-file-pane"))
      .toHaveTextContent('"path":"packages/mobile/AGENTS.md"');
    await page.getByRole("button", { name: "Close", exact: true }).last().click();
    await expect.element(page.getByTestId("ai-document-editor")).not.toBeInTheDocument();
    expect(fixture.flush).toHaveBeenCalledOnce();
    await expect.element(page.getByTestId("ai-documents-search")).toHaveValue("mobile");
  },
);

test("dirty close retains the standard guard; draft failure keeps the editor open", async () => {
  mount();
  await page.getByRole("button", { name: "Edit AGENTS.md", exact: true }).click();
  fixture.modified = true;
  await page.getByRole("button", { name: "Close", exact: true }).last().click();
  await expect.poll(() => fixture.confirm.mock.calls.length).toBe(1);
  expect(fixture.resume).toHaveBeenCalledOnce();
  expect(fixture.flush).not.toHaveBeenCalled();
  fixture.confirm.mockResolvedValue(true);
  fixture.flush.mockRejectedValueOnce(new Error("storage failed"));
  await page.getByRole("button", { name: "Close", exact: true }).last().click();
  await expect.element(page.getByText(/Could not preserve your draft/)).toBeVisible();
  expect(fixture.resume).toHaveBeenCalledTimes(2);
  await page.getByRole("button", { name: "Close", exact: true }).last().click();
  await expect.element(page.getByTestId("ai-document-editor")).not.toBeInTheDocument();
});

test("project changes fence pending discovery and hidden panels start no follow-up search", async () => {
  let finish!: (value: Awaited<ReturnType<DocumentClient["listDirectory"]>>) => void;
  const client = clientFixture();
  vi.mocked(client.listDirectory).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const { view, draw, props } = mount(client);
  await expect.poll(() => vi.mocked(client.listDirectory).mock.calls.length).toBe(1);
  const nextClient = clientFixture(["GEMINI.md"]);
  view.rerender(draw({ ...props, client: nextClient, cwd: "/project-b", projectId: "project-b" }));
  finish({ path: ".", entries: [] });
  await expect
    .element(page.getByRole("button", { name: "Edit GEMINI.md", exact: true }))
    .toBeVisible();
  expect(client.searchFiles).not.toHaveBeenCalled();
  view.rerender(draw(props, false));
  expect(client.searchFiles).not.toHaveBeenCalled();
});

test("empty, denied and partial results have distinct feedback", async () => {
  const client = clientFixture([]);
  mount(client);
  await expect
    .element(page.getByText("No AI instruction documents found in this project."))
    .toBeVisible();
  expect(searchToCardGap()).toBe(12);
  vi.mocked(client.searchFiles).mockRejectedValueOnce(new Error("private/path"));
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect.element(page.getByText(/Some locations could not be checked/)).toBeVisible();
  expect(document.body.textContent).not.toContain("private/path");
  vi.mocked(client.searchFiles).mockResolvedValueOnce({
    results: [{ path: "AGENTS.md" }],
    scanned: 4000,
    skipped: 1,
    truncated: true,
  });
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect.element(page.getByText(/The search reached a limit/)).toBeVisible();
});
