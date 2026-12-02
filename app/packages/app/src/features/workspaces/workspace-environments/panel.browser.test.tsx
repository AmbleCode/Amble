import { act, createElement, type ElementType } from "react";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type {
  EnvironmentData,
  EnvironmentRecipe,
  EnvironmentReview,
  EnvironmentRuntime,
  EnvironmentSnapshot,
} from "@getpaseo/protocol/workspace-environments";
import { WorkspaceEnvironmentsModel } from "./model";
import { WorkspaceEnvironmentsPanel } from "./panel";
import { darkTheme, lightTheme, type Theme } from "@/styles/theme";

const appearance = vi.hoisted(() => ({ mode: "light" }));
// Keep native-web controls and layout, with the actual production theme tokens.
vi.mock("react-native-unistyles", async () => {
  const themes = await import("@/styles/theme");
  const current = () => (appearance.mode === "dark" ? themes.darkTheme : themes.lightTheme);
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: {
        breakpoint: window.innerWidth < 500 ? "xs" : "md",
        insets: { top: 0, right: 0, bottom: 0, left: 0 },
      },
    }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      create: (styles: Record<string, unknown> | ((theme: Theme) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (Component: ElementType, mapping?: (theme: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

const confirm = vi.hoisted(() => vi.fn().mockResolvedValue(false));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: confirm }));

const scope = { projectId: "project-a", workspaceId: "workspace-a" };
const hash = "a".repeat(64);
const command = { file: "node", args: ["scripts/environment.cjs", "create"], timeoutSeconds: 60 };
const recipe: EnvironmentRecipe = {
  id: "local-dev",
  name: "Disposable development machine with a long readable name",
  create: command,
  destroy: { ...command, args: ["scripts/environment.cjs", "destroy"] },
  reconcile: { ...command, args: ["scripts/environment.cjs", "reconcile"] },
};
const review: EnvironmentReview = {
  reviewId: "review-a",
  scope,
  action: "create",
  recipeId: recipe.id,
  recipeName: recipe.name,
  recipeHash: hash,
  catalogHash: hash,
  runtimeRevision: 0,
  command,
  expiresAt: Date.now() + 300000,
};
const runtime: EnvironmentRuntime = {
  runtimeId: "runtime-a",
  scope,
  recipeId: recipe.id,
  recipeName: recipe.name,
  recipeHash: hash,
  revision: 2,
  state: "unknown",
  updatedAt: Date.now(),
  operationId: "operation-a",
  lastAction: "create",
  availableActions: ["reconcile", "destroy"],
  connectionType: null,
  diagnostic: "ENVIRONMENT_UNKNOWN",
};
function setup(saved: EnvironmentRuntime | null = null) {
  const snapshot: EnvironmentSnapshot = {
    kind: "snapshot",
    catalog: { version: 1, recipes: [recipe] },
    contents: JSON.stringify({ version: 1, recipes: [recipe] }, null, 2),
    catalogHash: hash,
    runtime: saved,
    diagnostic: null,
  };
  const request = vi
    .fn<(scope: unknown, command: unknown) => Promise<EnvironmentData>>()
    .mockResolvedValue(snapshot);
  const model = new WorkspaceEnvironmentsModel({
    scope,
    client: { request },
    openConnection: vi.fn(),
    operationId: () => "operation-a",
  });
  return { model, request, snapshot };
}
afterEach(() => {
  cleanup();
  confirm.mockClear();
  appearance.mode = "light";
});

test("catalog recipe intent focuses the retained invalid draft without saving or executing", async () => {
  const f = setup();
  await f.model.refresh();
  const props = {
    model: f.model,
    computerName: "Fixture computer",
    projectName: "Shop",
    workspaceName: "Checkout",
  };
  const view = render(<WorkspaceEnvironmentsPanel {...props} />);
  const editor = view.getByRole("textbox", {
    name: "Environment recipes JSON",
  }) as HTMLTextAreaElement;
  fireEvent.change(editor, { target: { value: "{ unfinished recipe" } });
  view.getByRole("button", { name: "Refresh" }).focus();
  const requests = f.request.mock.calls.length;
  view.rerender(<WorkspaceEnvironmentsPanel {...props} editRecipesIntent={1} />);
  await waitFor(() => expect(document.activeElement).toBe(editor));
  expect(view.getByRole("textbox", { name: "Environment recipes JSON" })).toBe(editor);
  expect(editor.value).toBe("{ unfinished recipe");
  expect(f.request).toHaveBeenCalledTimes(requests);
  f.model.dispose();
});

describe("workspace environment review and recovery", () => {
  test("selection only opens review, then an explicit action runs the exact reviewed command", async () => {
    const f = setup();
    await f.model.refresh();
    f.request.mockResolvedValueOnce({ kind: "review", review });
    const view = render(
      <WorkspaceEnvironmentsPanel
        model={f.model}
        computerName="Fixture computer"
        projectName="Shop"
        workspaceName="Checkout"
      />,
    );
    fireEvent.click(view.getByRole("button", { name: `Review ${recipe.name}` }));
    await waitFor(() =>
      expect(view.getByRole("button", { name: "Run reviewed command" })).toBeTruthy(),
    );
    expect(view.getByText(/Recipe SHA256:/)).toBeTruthy();
    expect(f.request.mock.calls.map(([, cmd]) => (cmd as { kind: string }).kind)).toEqual([
      "list",
      "review",
    ]);
    f.request.mockResolvedValueOnce({
      kind: "runtime",
      runtime: { ...runtime, state: "creating", availableActions: [] },
    });
    fireEvent.click(view.getByRole("button", { name: "Run reviewed command" }));
    await waitFor(() => expect(view.getByText("Last reported: creating")).toBeTruthy());
    expect(f.request.mock.calls.at(-1)?.[1]).toEqual({
      kind: "execute",
      reviewId: "review-a",
      operationId: "operation-a",
    });
    f.model.dispose();
  });

  test("a lost command response offers refresh and reviewed reconciliation while preserving edits", async () => {
    const f = setup();
    await f.model.refresh();
    const view = render(
      <WorkspaceEnvironmentsPanel
        model={f.model}
        computerName="Fixture computer"
        projectName="Shop"
        workspaceName="Checkout"
      />,
    );
    f.request.mockResolvedValueOnce({ kind: "review", review });
    fireEvent.click(view.getByRole("button", { name: `Review ${recipe.name}` }));
    await waitFor(() =>
      expect(view.getByRole("button", { name: "Run reviewed command" })).toBeTruthy(),
    );
    f.request.mockRejectedValueOnce(new Error("PRIVATE_TOKEN should never be shown"));
    fireEvent.click(view.getByRole("button", { name: "Run reviewed command" }));
    await waitFor(() => expect(view.getByText(/Command delivery is unconfirmed/)).toBeTruthy());
    expect(view.queryByText(/PRIVATE_TOKEN/)).toBeNull();
    f.request.mockResolvedValueOnce({ ...f.snapshot, runtime });
    fireEvent.click(view.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(view.getByText("Last reported: unknown")).toBeTruthy());
    expect(view.queryByRole("button", { name: `Review ${recipe.name}` })).toBeNull();
    f.request.mockResolvedValueOnce({
      kind: "review",
      review: { ...review, action: "reconcile", runtimeRevision: 2 },
    });
    fireEvent.click(view.getByRole("button", { name: "Check provider state" }));
    await waitFor(() => expect(view.getByText("Review: Check provider state")).toBeTruthy());
    const editor = view.getByRole("textbox", { name: "Environment recipes JSON" });
    fireEvent.change(editor, { target: { value: '{"version":' } });
    f.request.mockResolvedValueOnce({ ...f.snapshot, runtime });
    fireEvent.click(view.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(f.model.getSnapshot().pending).toBeNull());
    expect((editor as HTMLTextAreaElement).value).toBe('{"version":');
    expect(view.queryByRole("button", { name: "Run reviewed command" })).toBeNull();
    f.model.dispose();
  });

  test("destroy retains the existing explicit destructive confirmation", async () => {
    const f = setup(runtime);
    await f.model.refresh();
    f.request.mockResolvedValueOnce({
      kind: "review",
      review: { ...review, action: "destroy", runtimeRevision: 2 },
    });
    const view = render(
      <WorkspaceEnvironmentsPanel
        model={f.model}
        computerName="Fixture computer"
        projectName="Shop"
        workspaceName="Checkout"
      />,
    );
    fireEvent.click(view.getByRole("button", { name: "Destroy environment" }));
    await waitFor(() =>
      expect(view.getByRole("button", { name: "Run reviewed command" })).toBeTruthy(),
    );
    fireEvent.click(view.getByRole("button", { name: "Run reviewed command" }));
    await waitFor(() =>
      expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ destructive: true })),
    );
    expect(
      f.request.mock.calls.filter(([, cmd]) => (cmd as { kind: string }).kind === "execute"),
    ).toHaveLength(0);
    f.model.dispose();
  });

  test("desktop and compact panels show long scope names and recovery controls without horizontal overflow", async () => {
    for (const width of [1000, 390]) {
      appearance.mode = width === 390 ? "dark" : "light";
      await page.viewport(width, 1000);
      const f = setup(runtime);
      await f.model.refresh();
      const container = document.createElement("div");
      container.style.width = `${width}px`;
      container.style.height = "1000px";
      container.style.display = "flex";
      container.style.flexDirection = "column";
      container.style.backgroundColor = (width === 390 ? darkTheme : lightTheme).colors.surface0;
      document.body.append(container);
      const view = render(
        <WorkspaceEnvironmentsPanel
          model={f.model}
          computerName="My development computer with a long name"
          projectName="Customer checkout application"
          workspaceName="A long-running workspace for checkout testing"
        />,
        { container },
      );
      await act(async () => {
        await Promise.resolve();
      });
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
      expect(view.getByRole("button", { name: "Check provider state" })).toBeTruthy();
      const editor = view.getByRole("textbox", { name: "Environment recipes JSON" });
      // FormTextInput applies dimensions to its outer chrome; the editable area
      // is smaller by the shared control padding.
      expect(editor.parentElement?.getBoundingClientRect().height).toBeGreaterThanOrEqual(160);
      expect(editor.getBoundingClientRect().height).toBeGreaterThanOrEqual(120);
      expect((editor as HTMLTextAreaElement).scrollHeight).toBeGreaterThan(editor.clientHeight);
      await expect
        .element(page.getByRole("textbox", { name: "Environment recipes JSON" }))
        .toBeVisible();
      await page.screenshot({ element: container });
      view.unmount();
      container.remove();
      f.model.dispose();
    }
  });
});
