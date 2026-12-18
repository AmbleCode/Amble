import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";
import { i18n } from "@/i18n/i18next";
import type { UsageDisplay } from "./display";
import type { UsageReportEntry } from "./types";

vi.mock("lucide-react-native", async () => import("lucide-react"));
vi.mock("@/components/provider-icons", () => ({
  useProviderIcons: () =>
    function resolveIcon() {
      return function Icon({ color }: { color: string }) {
        return <svg width="18" height="18" fill={color} data-testid="provider-icon" />;
      };
    },
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  return {
    StyleSheet: {
      create: (factory: (theme: typeof darkTheme) => Record<string, unknown>) =>
        new Proxy({}, { get: (_target, key) => factory(darkTheme)[String(key)] }),
    },
    useUnistyles: () => ({ theme: darkTheme, rt: {}, breakpoint: undefined }),
    withUnistyles: (Component: React.ElementType) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: typeof darkTheme) => object }) {
        return React.createElement(Component, { ...props, ...uniProps?.(darkTheme) });
      },
  };
});
vi.mock("./card", () => ({
  UsageCard: function StubCard({ entry }: { entry: UsageReportEntry }) {
    return <div data-testid={`usage-card-${entry.id}`}>card {entry.id}</div>;
  },
}));

import { GroupedUsageReports } from "./grouped-reports";

function weekly(id: string, usedPct: number, account: string): UsageReportEntry {
  return {
    id,
    sourceId: "codex",
    sourceLabel: "Codex",
    account: { label: account },
    fetchedAt: "2026-10-04T00:00:00Z",
    report: { status: "available", windows: [{ id: "week", label: "Weekly", usedPct }] },
  };
}
const alice = weekly("codex:alice", 20, "Alice");
const bob = weekly("codex:bob", 65, "Bob");
const display: UsageDisplay = {
  displayAs: "used",
  setDisplayAs: () => undefined,
  isPinned: () => false,
  togglePin: () => undefined,
  arrange: (reports) => [...reports],
  arrangeCards: () => undefined,
  isCardOn: () => true,
  setCardOn: () => undefined,
};

let root: Root;
let container: HTMLDivElement;
beforeEach(async () => {
  await i18n.changeLanguage("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});
async function render(reports: UsageReportEntry[]) {
  await act(async () =>
    root.render(
      <PanelVisibilityProvider visible>
        <GroupedUsageReports
          serverId="host"
          reports={reports}
          display={display}
          pinnable={false}
          refreshable={false}
        />
      </PanelVisibilityProvider>,
    ),
  );
}
const drawer = (id: string) => page.getByTestId(`usage-drawer-${id}`);
const expanded = (id: string) => drawer(id).element().getAttribute("aria-expanded");

test("a provider with one account still renders one collapsed drawer", async () => {
  await render([alice]);
  expect(document.querySelectorAll('[data-testid^="usage-drawer-"]')).toHaveLength(1);
  expect(expanded("codex:alice")).toBe("false");
  expect(document.querySelector('[data-testid^="usage-card-"]')).toBeNull();
});

test("two accounts render collapsed drawers named by account and summary", async () => {
  await render([alice, bob]);
  const buttons = document.querySelectorAll('[data-testid^="usage-drawer-"]');
  expect(buttons).toHaveLength(2);
  await expect
    .element(page.getByRole("button", { name: "Alice, 80% weekly remaining" }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Bob, 35% weekly remaining" }))
    .toBeVisible();
  expect(expanded("codex:alice")).toBe("false");
  expect(expanded("codex:bob")).toBe("false");
  expect(document.querySelector('[data-testid^="usage-card-"]')).toBeNull();
});

test("clicking a header expands it, mounts the card, and clicking again collapses it", async () => {
  await render([alice, bob]);
  await drawer("codex:alice").click();
  expect(expanded("codex:alice")).toBe("true");
  expect(expanded("codex:bob")).toBe("false");
  await expect.element(page.getByTestId("usage-card-codex:alice")).toBeVisible();
  expect(document.querySelector('[data-testid="usage-card-codex:bob"]')).toBeNull();
  await drawer("codex:alice").click();
  expect(expanded("codex:alice")).toBe("false");
  await expect.element(page.getByTestId("usage-card-codex:alice")).not.toBeVisible();
});

test("expand state survives a refresh that keeps report ids", async () => {
  await render([alice, bob]);
  await drawer("codex:bob").click();
  await render([weekly("codex:alice", 30, "Alice"), weekly("codex:bob", 70, "Bob")]);
  expect(expanded("codex:bob")).toBe("true");
  expect(expanded("codex:alice")).toBe("false");
  await expect
    .element(page.getByRole("button", { name: "Bob, 30% weekly remaining" }))
    .toBeVisible();
  await expect.element(page.getByTestId("usage-card-codex:bob")).toBeVisible();
});

test("summaries are weekly, unavailable or failed, never invented", async () => {
  const noWeekly = weekly("codex:none", 0, "NoWeek");
  noWeekly.report = {
    status: "available",
    windows: [{ id: "session", label: "Session", usedPct: 10 }],
  };
  const failed = weekly("codex:failed", 0, "Broken");
  failed.report = { status: "error", message: "boom" } as unknown as UsageReportEntry["report"];
  await render([alice, noWeekly, failed]);
  await expect
    .element(page.getByRole("button", { name: "Alice, 80% weekly remaining" }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "NoWeek, Weekly usage unavailable" }))
    .toBeVisible();
  await expect.element(page.getByRole("button", { name: "Broken, Usage failed" })).toBeVisible();
  expect(
    page.getByRole("button", { name: "NoWeek, Weekly usage unavailable" }).element().textContent,
  ).not.toMatch(/\d+%/);
});

test("Enter and Space on the focused header toggle it", async () => {
  await render([alice, bob]);
  drawer("codex:alice").element().focus();
  await userEvent.keyboard("{Enter}");
  expect(expanded("codex:alice")).toBe("true");
  await userEvent.keyboard("{Enter}");
  expect(expanded("codex:alice")).toBe("false");
  await userEvent.keyboard(" ");
  expect(expanded("codex:alice")).toBe("true");
  await userEvent.keyboard(" ");
  expect(expanded("codex:alice")).toBe("false");
});
