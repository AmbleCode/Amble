import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { EventResponsibilityDisclosure } from "@/features/events-and-schedules/event-responsibilities";
import type {
  EventResponsibilitySnapshot,
  EventWorkflowAction,
} from "@getpaseo/protocol/event-responsibilities";
import { i18n as testI18n } from "@/i18n/i18next";
void testI18n;
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  return {
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    useUnistyles: () => ({ theme: darkTheme, rt: { themeName: "dark" } }),
    StyleSheet: {
      create: (styles: object | ((theme: typeof darkTheme) => object)) =>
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
const mocks = vi.hoisted(() => {
  const snapshot = vi.fn(),
    action = vi.fn(),
    claim = vi.fn();
  return {
    snapshot,
    action,
    claim,
    open: vi.fn(),
    draft: vi.fn(),
    client: {
      eventResponsibilitySnapshot: snapshot,
      eventResponsibilityWorkflow: action,
      eventResponsibilityClaim: claim,
    },
  };
});
vi.mock("@/runtime/host-runtime", () => ({ useHostRuntimeIsConnected: () => true }));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({
      sessions: {
        host: {
          client: mocks.client,
          serverInfo: { features: { eventResponsibilities: true, eventWorkflows: true } },
          workspaces: new Map([
            [
              "workspace",
              { projectId: "project", projectDisplayName: "Registered violetbridge project" },
            ],
          ]),
          agents: new Map([
            [
              "reference",
              {
                id: "reference",
                workspaceId: "workspace",
                title: "Reviewed conversation with a long descriptive name",
                provider: "codex-reviewed-account",
                model: "reviewed-model",
              },
            ],
          ]),
        },
      },
    }),
}));
vi.mock("@/stores/workspace-layout-store", () => ({
  useWorkspaceLayoutStore: { getState: () => ({ openTab: mocks.open }) },
}));
vi.mock("@/stores/draft-store", () => ({
  useDraftStore: { getState: () => ({ saveDraftInput: mocks.draft }) },
}));

test.each([390, 1120])(
  "production themed Scripts workflow review, bound validation, collapse drafts and task link at %ipx",
  async (width) => {
    await page.viewport(width, 1000);
    let snapshot: EventResponsibilitySnapshot = {
      scope: { projectId: "project", workspaceId: "workspace", scriptName: "failure" },
      enabled: true,
      availability: "listening",
      proposals: [],
      monitoring: "connected_session",
      offlinePolicy: "Missed runs unknown",
      workflow: { enabled: false, reviewRequired: false, reviewed: null, results: [] },
    };
    mocks.snapshot.mockImplementation(async () => structuredClone(snapshot));
    mocks.action.mockImplementation(async (_scope, action: EventWorkflowAction) => {
      if (action.action === "review")
        snapshot.workflow = {
          enabled: false,
          reviewRequired: false,
          reviewed: {
            ...action.input,
            reviewHash: "a".repeat(64),
            provider: "codex-reviewed-account",
            model: "reviewed-model",
            mode: "default",
          },
          results: [],
        };
      if (action.action === "enable") snapshot.workflow!.enabled = action.enabled;
      return structuredClone(snapshot);
    });
    const container = document.createElement("div");
    container.style.cssText = `width:${width}px; background:#161616`;
    document.body.append(container);
    const root = createRoot(container);
    const query = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    try {
      await act(async () =>
        root.render(
          <QueryClientProvider client={query}>
            <EventResponsibilityDisclosure
              serverId="host"
              workspaceId="workspace"
              scriptName="failure"
            />
          </QueryClientProvider>,
        ),
      );
      await page.getByRole("button", { name: "Failure responsibility for failure" }).click();
      await expect
        .element(page.getByText("Reviewed failure workflow", { exact: true }))
        .toBeVisible();
      await page
        .getByRole("button", {
          name: "Configuration from conversation (Choose a conversation in this workspace)",
        })
        .click();
      await page
        .getByText("Reviewed conversation with a long descriptive name", { exact: true })
        .last()
        .click();
      await page
        .getByRole("textbox", { name: "Workflow prompt" })
        .fill("Preserve violetbridge and diagnose this failed script.");
      await page.getByRole("textbox", { name: "Maximum running seconds" }).fill("0");
      await expect
        .element(page.getByRole("button", { name: "Save workflow for review" }))
        .toBeDisabled();
      await page.getByRole("textbox", { name: "Maximum running seconds" }).fill("15");
      await page.getByRole("button", { name: "Failure responsibility for failure" }).click();
      await page.getByRole("button", { name: "Failure responsibility for failure" }).click();
      await expect
        .element(page.getByRole("textbox", { name: "Workflow prompt" }))
        .toHaveValue("Preserve violetbridge and diagnose this failed script.");
      await page.getByRole("button", { name: "Save workflow for review" }).click();
      await expect
        .element(page.getByRole("button", { name: "Approve and enable workflow" }))
        .toBeVisible();
      expect(snapshot.workflow!.enabled).toBe(false);
      expect(container.textContent).toContain("Project: Registered violetbridge project");
      expect(container.textContent).toContain("Workspace: workspace");
      expect(container.textContent).toContain("Script: failure");
      expect(container.textContent).toContain("Account/provider profile: codex-reviewed-account");
      expect(container.textContent).toContain("reviewed provider permissions");
      expect(mocks.claim).not.toHaveBeenCalled();
      expect(mocks.draft).not.toHaveBeenCalled();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `../../../../../../../output/research12-event-workflows/review-${width}.png`,
        fullPage: true,
      });
      await page.getByRole("button", { name: "Approve and enable workflow" }).click();
      await expect.element(page.getByRole("button", { name: "Disable workflow" })).toBeVisible();
      snapshot.workflow!.results = [
        {
          proposalId: "b".repeat(64),
          agentId: "11111111-1111-4111-8111-111111111111",
          requestIdentity: `event-workflow-${"b".repeat(64)}`,
          state: "started",
        },
      ];
      await page.getByRole("button", { name: "Refresh workflow status" }).click();
      await page.getByRole("button", { name: "Open task conversation" }).click();
      await vi.waitFor(() =>
        expect(mocks.open).toHaveBeenCalledWith(
          expect.objectContaining({
            target: { kind: "agent", agentId: snapshot.workflow!.results[0].agentId },
          }),
        ),
      );
      snapshot.workflow!.results[0].state = "unknown";
      await page.getByRole("button", { name: "Refresh workflow status" }).click();
      await expect
        .element(page.getByRole("button", { name: "Open task conversation" }))
        .toBeDisabled();
      await page.screenshot({
        path: `../../../../../../../output/research12-event-workflows/unknown-${width}.png`,
        fullPage: true,
      });
    } finally {
      await act(async () => root.unmount());
      container.remove();
      query.clear();
      vi.clearAllMocks();
    }
  },
);
