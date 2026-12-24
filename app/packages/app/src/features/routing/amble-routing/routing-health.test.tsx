/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ambleRoutingResources } from "@/i18n/resources/amble-routing";
import { RoutingHealthIndicator } from "./routing-health-indicator";
import {
  deriveRoutingHealth,
  FAILOVER_WINDOW_MS,
  HEALTH_STALE_AFTER_MS,
  type RoutingHealthInput,
} from "./routing-health";
import type { AmbleRoutingHealth } from "./types";

Object.assign(globalThis, { React });
vi.mock("react-native-unistyles", () => ({ StyleSheet: { create: () => ({}) } }));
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

const NOW = Date.UTC(2026, 10, 9, 12, 0, 0);
const iso = (ms: number) => new Date(ms).toISOString();
const health = (overrides: Partial<AmbleRoutingHealth> = {}): AmbleRoutingHealth => ({
  generatedAt: iso(NOW),
  enabled: true,
  activeEntryId: "a",
  coolingDownEntryIds: [],
  allExhausted: false,
  ...overrides,
});
const input = (overrides: Partial<RoutingHealthInput> = {}): RoutingHealthInput => ({
  health: health(),
  receivedAtMs: NOW,
  readFailed: false,
  readSucceeded: true,
  nowMs: NOW,
  ...overrides,
});

test("a fresh healthy snapshot is running", () => {
  expect(deriveRoutingHealth(input())).toEqual({ kind: "running", entryId: "a" });
});

test("an older host without a snapshot is unavailable, never running", () => {
  expect(deriveRoutingHealth(input({ health: undefined, receivedAtMs: undefined }))).toEqual({
    kind: "unavailable",
    cause: "unsupported",
  });
});

test("before any read succeeds the status is unavailable", () => {
  expect(
    deriveRoutingHealth(
      input({ health: undefined, receivedAtMs: undefined, readSucceeded: false }),
    ),
  ).toEqual({ kind: "unavailable", cause: "unreachable" });
});

test("a snapshot older than the stale limit is not running", () => {
  const status = deriveRoutingHealth(input({ nowMs: NOW + HEALTH_STALE_AFTER_MS + 1 }));
  expect(status).toEqual({ kind: "unavailable", cause: "stale" });
});

test("a failed read hides the last good snapshot behind unavailable", () => {
  expect(deriveRoutingHealth(input({ readFailed: true }))).toEqual({
    kind: "unavailable",
    cause: "unreachable",
  });
});

test("a host-reported routing error is not running", () => {
  const status = deriveRoutingHealth(
    input({ health: health({ errorCode: "AMBLE_ROUTING_LIST_QUARANTINED" }) }),
  );
  expect(status).toEqual({ kind: "unavailable", cause: "error" });
});

test("no enabled entry is off; every entry cooling down is exhausted", () => {
  expect(deriveRoutingHealth(input({ health: health({ enabled: false }) })).kind).toBe("paused");
  expect(
    deriveRoutingHealth(input({ health: health({ allExhausted: true, activeEntryId: undefined }) }))
      .kind,
  ).toBe("exhausted");
});

test("a recent failover reports the account now serving and why, then settles", () => {
  const moved = health({
    activeEntryId: "b",
    lastFailoverAt: iso(NOW - 60_000),
    lastFailoverReason: "usage",
  });
  expect(deriveRoutingHealth(input({ health: moved }))).toEqual({
    kind: "failing_over",
    entryId: "b",
    reason: "usage",
  });
  const old = health({
    activeEntryId: "b",
    lastFailoverAt: iso(NOW - FAILOVER_WINDOW_MS - 1000),
    lastFailoverReason: "usage",
  });
  expect(deriveRoutingHealth(input({ health: old })).kind).toBe("running");
});

test("the indicator says Amble Routing in words and names the new account and reason", () => {
  const view = render(
    <RoutingHealthIndicator
      status={{ kind: "failing_over", entryId: "b", reason: "usage" }}
      entryName="Claude key 2"
    />,
  );
  const text = view.getByTestId("amble-routing-health-text").textContent;
  expect(text).toBe("Amble Routing moved to Claude key 2 · session limit reached");
  expect(view.getByRole("status").getAttribute("aria-label")).toBe(text);
});

test("each state has its own words, so color is never the only signal", () => {
  const labels = (
    [
      { kind: "running" },
      { kind: "exhausted" },
      { kind: "paused" },
      { kind: "unavailable", cause: "stale" },
      { kind: "unavailable", cause: "unsupported" },
    ] as const
  ).map((status) => {
    const view = render(<RoutingHealthIndicator status={status} />);
    const text = view.getByTestId("amble-routing-health-text").textContent;
    view.unmount();
    return text;
  });
  expect(new Set(labels).size).toBe(labels.length);
  expect(labels[0]).toBe("Amble Routing is running");
});
