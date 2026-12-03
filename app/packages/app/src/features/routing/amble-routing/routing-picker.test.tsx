/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ambleRoutingResources } from "@/i18n/resources/amble-routing";
import { buildPickerRows, type RoutingHealthStatus } from "./routing-health";
import { RoutingPickerList } from "./routing-picker-view";
import type { AmbleRoutingEntry, AmbleRoutingUsageEntry } from "./types";

Object.assign(globalThis, { React });
vi.mock("react-native-unistyles", () => ({ StyleSheet: { create: () => ({}) } }));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => true }));
vi.mock("@/runtime/host-runtime", () => ({ useHostRuntimeClient: () => null }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, string>) => {
      const text = key
        .replace(/^ambleRouting\./, "")
        .split(".")
        .reduce<unknown>(
          (node, part) => (node as Record<string, unknown> | undefined)?.[part],
          ambleRoutingResources.en,
        );
      return String(text).replace(/\{\{(\w+)\}\}/g, (_, name: string) => values?.[name] ?? "");
    },
  }),
}));
afterEach(cleanup);

const entries: AmbleRoutingEntry[] = [
  { id: "a", providerId: "p1", label: "Claude key 1" },
  { id: "b", providerId: "p2", label: "Claude key 2" },
  { id: "c", providerId: "p3", label: "GPT login", enabled: false },
  { id: "d", providerId: "p4", label: "Gemini key" },
];
const usage: AmbleRoutingUsageEntry[] = [
  {
    entryId: "a",
    providerId: "p1",
    status: "cooling_down",
    reason: "usage",
    resetsAt: "2026-11-09T18:00:00.000Z",
  },
  { entryId: "b", providerId: "p2", status: "available" },
  { entryId: "d", providerId: "p4", status: "cooling_down", reason: "rate" },
];
const failingOver: RoutingHealthStatus = { kind: "failing_over", entryId: "b", reason: "usage" };

test("marks the serving account, the ones at their limit, and the off one, in priority order", () => {
  const rows = buildPickerRows({ entries, usage, status: failingOver });
  expect(rows.map((row) => [row.position, row.state.kind])).toEqual([
    [1, "cooling_down"],
    [2, "serving"],
    [3, "off"],
    [4, "cooling_down"],
  ]);
});

test("an older host or stale snapshot lists the accounts with no serving marker", () => {
  for (const status of [
    { kind: "unavailable", cause: "unsupported" },
    { kind: "unavailable", cause: "stale" },
  ] as const) {
    const rows = buildPickerRows({ entries, usage: [], status });
    expect(rows.some((row) => row.state.kind === "serving")).toBe(false);
    expect(rows).toHaveLength(4);
  }
});

test("the list names each account's state in words with an accessible name", () => {
  const rows = buildPickerRows({ entries, usage, status: failingOver });
  const view = render(<RoutingPickerList rows={rows} />);
  expect(view.getAllByRole("listitem")).toHaveLength(4);
  const serving = view.getByTestId("amble-routing-picker-row-b");
  expect(
    serving.getAttribute("aria-label") ?? serving.getAttribute("accessibilitylabel"),
  ).toContain("2. Claude key 2: Serving now");
  expect(serving.textContent).toContain("Serving now");
  expect(view.getByTestId("amble-routing-picker-row-a").textContent).toContain(
    "session limit reached",
  );
  expect(view.getByTestId("amble-routing-picker-row-d").textContent).toContain(
    "rate limit reached",
  );
  expect(view.getByTestId("amble-routing-picker-row-c").textContent).toContain("Off");
});
