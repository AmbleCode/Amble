import { CommandCenterProvider } from "@/command-center/provider";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { DotsWorkspace } from "./workspace";
import { createDotsRepository } from "./repository";
import { emptyDotsData } from "./model";
const appearance = vi.hoisted(() => ({ mode: "dark" }));
function noAction() {}
const conversationDraft = <input aria-label="Conversation draft" defaultValue="Retained draft" />;
function createActions(repository: ReturnType<typeof createDotsRepository>) {
  return {
    change: repository.change,
    createId: () => "new",
    confirm: async () => false,
    prepareChat: noAction,
    renderComposer: () => <input aria-label="Specialist task" />,
  };
}
vi.mock("lucide-react-native", async () => import("lucide-react"));
// A lifecycle probe: unlike the production sheet, the marker remains mounted
// while hidden, so a Bots navigation sheet would be seen even when closed.
// Keep the real sheet exports without awaiting a manual mock during module evaluation.
vi.mock("@/components/adaptive-modal-sheet", { spy: true });
vi.mocked(AdaptiveModalSheet).mockImplementation(({ header, visible, children }) => (
  <div data-sheet-owner={header?.title}>{visible ? children : null}</div>
));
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
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (key: string, values: Record<string, string> = {}) =>
      key === "common.actions.close"
        ? "Close"
        : (values.defaultValue ?? key).replace(
            /\{\{(\w+)\}\}/gu,
            (_match, name: string) => values[name],
          ),
  }),
}));

test("compact Bots menu returns to the overview without a sheet and keeps the draft across widening", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(440, 900);
  const repository = createDotsRepository({
    getItem: async () => null,
    setItem: async () => {},
    removeItem: async () => {},
  });
  await repository.load();
  repository.change(() => ({
    ...emptyDotsData(),
    dots: [{ id: "writer", name: "Writer", instructions: "", spaceId: null }],
    selectedDotId: "writer",
  }));
  const actions = createActions(repository);
  const container = document.createElement("div");
  Object.assign(container.style, { height: "100vh", display: "flex" });
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <CommandCenterProvider>
          <DotsWorkspace
            snapshot={repository.getSnapshot()}
            actions={actions}
            retry={noAction}
            copyBackup={noAction}
            reloadSaved={noAction}
            conversationKey="saved-chat"
            conversation={conversationDraft}
          />
        </CommandCenterProvider>,
      ),
    );
    const draft = page.getByRole("textbox", { name: "Conversation draft" });
    await draft.fill("Kept on a phone");
    const draftInput = draft.element() as HTMLInputElement;
    // On a phone the menu button returns to the Bots overview; no navigation sheet mounts.
    await page.getByRole("button", { name: "Toggle Bots navigation", exact: true }).click();
    const overview = page.getByTestId("bots-overview");
    await expect.element(overview).toBeVisible();
    expect(overview.element().textContent).toContain("Writer");
    expect(container.querySelector('[data-sheet-owner="Bots"]')).toBeNull();
    // Widening keeps the same conversation mounted, so the unsent draft survives.
    await page.viewport(1440, 900);
    await expect
      .poll(() => container.querySelector('input[aria-label="Conversation draft"]'))
      .toBe(draftInput);
    expect(draftInput.value).toBe("Kept on a phone");
    expect(container.querySelector('[data-sheet-owner="Bots"]')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
