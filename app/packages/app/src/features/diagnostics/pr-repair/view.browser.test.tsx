import React, { act, useMemo, useState } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { i18n } from "@/i18n/i18next";
import type { Theme } from "@/styles/theme";
import { GitHubRepairView } from "./view";
import type { useGitHubRepair } from "./use-repair";
import { EMPTY_REPAIR_DRAFT, type RepairDraft } from "./store";
import { actionableFeedback, repairBlocker, type RepairContext } from "./model";
import { assignedItem, repairContext, repairPr } from "./fixtures";

const appearance = vi.hoisted(() => ({ width: 390, mode: "dark", scale: 1 }));
const calls = vi.hoisted(() => ({
  assign: vi.fn(),
  draftTask: vi.fn(),
  loadIssues: vi.fn(),
  open: vi.fn(),
}));
// Fixture ports replace host effects; shipped controls, copy, selection and layout render below.
vi.mock("./use-repair", () => ({ useGitHubRepair: vi.fn() }));
vi.mock("@/utils/navigate-to-agent", () => ({ navigateToAgent: calls.open }));
vi.mock("@/stores/navigation-active-workspace-store", () => ({ navigateToWorkspace: calls.open }));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: calls.open }));
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => appearance.width < 700,
}));
vi.mock("react-native-unistyles", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native-unistyles")>();
  const palettes = await import("@/styles/theme"),
    native = await import("react-native");
  const theme = () => {
    const base = appearance.mode === "dark" ? palettes.darkTheme : palettes.lightTheme;
    return {
      ...base,
      fontSize: Object.fromEntries(
        Object.entries(base.fontSize).map(([key, value]) => [key, value * appearance.scale]),
      ),
    } as Theme;
  };
  return {
    ...original,
    StyleSheet: {
      ...native.StyleSheet,
      create: (factory: Record<string, unknown> | ((value: Theme) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof factory === "function" ? factory(theme())[key] : factory[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (value: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (value: Theme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
    UnistylesRuntime: { themeName: "dark", setTheme: () => {} },
  };
});

const defaultContext = repairContext();
const deniedContext = { ...repairContext(), authorized: false };
const offlineContext = { ...repairContext(), connected: false };

function receiptDraft(item: ReturnType<typeof assignedItem>): RepairDraft {
  return { ...EMPTY_REPAIR_DRAFT, records: { [item.feedback.id]: item } };
}

function Fixture({
  tools = false,
  context = defaultContext,
  initial = EMPTY_REPAIR_DRAFT,
}: {
  tools?: boolean;
  context?: RepairContext;
  initial?: RepairDraft;
}) {
  const [draft, edit] = useState<RepairDraft>({ ...initial, agentId: "agent" });
  const state = useMemo<ReturnType<typeof useGitHubRepair>>(
    () => ({
      scopeKey: "fixture",
      draft,
      edit,
      context,
      blocker: repairBlocker(context),
      busy: false,
      notice: null,
      agents: [
        {
          id: "agent",
          title: "Repair selected work",
          cwd: context.scope.cwd,
          workspaceId: context.scope.workspaceId,
          busy: false,
        },
      ],
      feedback: actionableFeedback(repairPr()),
      evidence: undefined,
      issuesState: "idle",
      issues: [],
      canTriage: false,
      canAct: () => !repairBlocker(context),
      assign: async () => {
        calls.assign(draft.selected);
      },
      draftTask: async (kind) => {
        calls.draftTask(kind);
      },
      loadIssues: async () => {
        calls.loadIssues();
      },
      linkRun: async () => {},
      confirmAssignment: () => {},
      prepareAnotherDraft: () => {},
    }),
    [draft, context, edit],
  );
  return <GitHubRepairView state={state} tools={tools} />;
}

let root: Root | null = null,
  container: HTMLDivElement | null = null;
function renderFixture(element: React.ReactNode) {
  container = document.createElement("div");
  container.style.width = `${appearance.width}px`;
  document.body.append(container);
  root = createRegistriesRoot(container);
  act(() =>
    root!.render(
      <GestureHandlerRootView>
        <BottomSheetModalProvider>{element}</BottomSheetModalProvider>
      </GestureHandlerRootView>,
    ),
  );
}
beforeAll(async () => {
  await i18n.changeLanguage("en");
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  container = null;
  vi.clearAllMocks();
  appearance.scale = 1;
});

test("selection and opening GitHub do not send work; explicit Fix sends only selected feedback", async () => {
  renderFixture(<Fixture />);
  expect(calls.assign).not.toHaveBeenCalled();
  await userEvent.click(page.getByRole("checkbox", { name: "reviewer · selection.ts" }));
  expect(calls.assign).not.toHaveBeenCalled();
  await userEvent.click(page.getByRole("button", { name: "Fix selected feedback", exact: true }));
  expect(calls.assign).toHaveBeenCalledWith(["comment:comment-1"]);
});

test("Git tools defaults off, and enabling exposes explicit draft actions without dispatching", async () => {
  renderFixture(<Fixture tools />);
  await expect
    .element(page.getByRole("button", { name: "Review this PR" }))
    .not.toBeInTheDocument();
  await userEvent.click(page.getByRole("switch", { name: "Review and issue triage" }));
  expect(calls.draftTask).not.toHaveBeenCalled();
  expect(calls.loadIssues).not.toHaveBeenCalled();
  await userEvent.click(page.getByRole("button", { name: "Review this PR" }));
  expect(calls.draftTask).toHaveBeenCalledWith("review");
});

test("app-only authority shows no feedback, agent choices or advanced actions", () => {
  renderFixture(<Fixture context={deniedContext} />);
  expect(container?.textContent).toBe("");
  expect(calls.assign).not.toHaveBeenCalled();
});

test("offline retains last-known feedback with disabled assignment", async () => {
  renderFixture(<Fixture context={offlineContext} />);
  await expect
    .element(page.getByText("Offline — showing last-known feedback. Connect to assign work."))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Fix selected feedback", exact: true }))
    .toBeDisabled();
  await expect
    .element(page.getByRole("checkbox", { name: "reviewer · selection.ts" }))
    .toBeVisible();
});

test.each(["light", "dark"])(
  "wraps long receipt identifiers at compact and desktop widths in %s",
  async (mode) => {
    appearance.mode = mode;
    appearance.width = mode === "dark" ? 320 : 1180;
    appearance.scale = mode === "dark" ? 1.3 : 1;
    const item = assignedItem();
    item.feedback.label =
      "A long review thread and file path with selection and reconnection context";
    item.attempts[0]!.messageId = "a".repeat(64);
    const initial = receiptDraft(item);
    renderFixture(<Fixture initial={initial} />);
    await expect.element(page.getByText("Assigned", { exact: true })).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Open agent", exact: true }))
      .toBeVisible();
    expect(container!.scrollWidth).toBeLessThanOrEqual(container!.clientWidth + 1);
  },
);
