import { beforeEach, expect, test, vi } from "vitest";

const trace = vi.hoisted(() => ({ enabled: vi.fn(() => true), instant: vi.fn() }));
vi.mock("./native-trace", () => ({
  nativePerformanceTrace: { isEnabled: trace.enabled },
  traceInstant: trace.instant,
}));

import {
  beginConnectBudget,
  beginForegroundBudget,
  currentConnectBudget,
  disposeConnectBudget,
  endConnectStage,
  markDiscoveryState,
  markFirstContentLayout,
  observeConnectCatchUp,
  routeTimingObserver,
  startConnectStage,
} from "./connect-budget";

beforeEach(() => {
  disposeConnectBudget(currentConnectBudget("private-host"));
  disposeConnectBudget(currentConnectBudget("another-host"));
  trace.enabled.mockReturnValue(true);
  trace.instant.mockReset();
});

test("marks bounded route, cache, admission, catch-up and layout without identities", () => {
  const budget = beginConnectBudget("private-host");
  routeTimingObserver(budget)({ stage: "learned_lan", outcome: "failure", durationMs: 12 });
  markDiscoveryState(budget, "expired");
  endConnectStage(budget, "route_selection", "success");
  startConnectStage(budget, "encrypted_admission");
  endConnectStage(budget, "encrypted_admission", "success");
  startConnectStage(budget, "timeline_subscription");
  endConnectStage(budget, "timeline_subscription", "success");
  startConnectStage(budget, "history_catchup", "private-agent");
  markFirstContentLayout(budget, "private-agent", true, true);
  expect(
    trace.instant.mock.calls.some(([name]) => name === "amble.connect.content_layout_ready"),
  ).toBe(false);
  endConnectStage(budget, "history_catchup", "success", "private-agent");
  markFirstContentLayout(budget, "private-agent", true, true);
  markFirstContentLayout(budget, "private-agent", true, true);
  expect(
    trace.instant.mock.calls.filter(([name]) => name === "amble.connect.content_layout_ready"),
  ).toHaveLength(1);
  const output = JSON.stringify(trace.instant.mock.calls);
  expect(output).not.toContain("private-host");
  expect(output).not.toContain("private-agent");
  expect(output).not.toContain("publicKey");
  disposeConnectBudget(budget);
});

test("foreground reuse has no made-up durations and profiler failure is harmless", () => {
  const budget = beginForegroundBudget("private-host", true);
  const reuse = trace.instant.mock.calls.filter(
    ([name]) =>
      name === "amble.connect.route_selection" || name === "amble.connect.encrypted_admission",
  );
  expect(reuse).toHaveLength(2);
  expect(reuse.every(([, args]) => args.outcome === "reused" && !("ms" in args))).toBe(true);
  trace.instant.mockImplementation(() => {
    throw new Error("profiler failed");
  });
  expect(() => startConnectStage(budget, "timeline_subscription")).not.toThrow();
  trace.enabled.mockReturnValue(false);
  expect(() => beginConnectBudget("another-host")).not.toThrow();
  trace.enabled.mockReturnValue(true);
  disposeConnectBudget(budget);
});

test("superseded route callbacks and close cannot mark or end the next attempt", () => {
  const old = beginConnectBudget("private-host");
  const oldObserver = routeTimingObserver(old);
  const next = beginConnectBudget("private-host");
  const nextStart = trace.instant.mock.calls.findLast(
    ([name]) => name === "amble.connect.attempt",
  )?.[1].attempt;
  const before = trace.instant.mock.calls.length;
  oldObserver({ stage: "relay_ready", outcome: "success", durationMs: 10 });
  markDiscoveryState(old, "cached");
  endConnectStage(old, "route_selection", "cancelled");
  disposeConnectBudget(old);
  expect(trace.instant.mock.calls).toHaveLength(before);
  endConnectStage(next, "route_selection", "success");
  expect(trace.instant).toHaveBeenCalledWith(
    "amble.connect.route_selection.end",
    expect.objectContaining({ attempt: nextStart, outcome: "success" }),
  );
  disposeConnectBudget(next);
  expect(currentConnectBudget("private-host")).toBeUndefined();
});

test("two chat catch-ups and layout marks have distinct opaque ordinals", () => {
  const budget = beginConnectBudget("private-host");
  startConnectStage(budget, "history_catchup", "private-chat-A");
  startConnectStage(budget, "history_catchup", "private-chat-B");
  endConnectStage(budget, "history_catchup", "success", "private-chat-B");
  endConnectStage(budget, "history_catchup", "success", "private-chat-A");
  markFirstContentLayout(budget, "private-chat-A", true, true);
  markFirstContentLayout(budget, "private-chat-B", true, true);
  const layoutChats = trace.instant.mock.calls
    .filter(([name]) => name === "amble.connect.content_layout_ready")
    .map(([, args]) => args.chat);
  expect(layoutChats).toEqual(["1", "2"]);
  const catchupChats = trace.instant.mock.calls
    .filter(([name]) => name === "amble.connect.history_catchup.start")
    .map(([, args]) => args.chat);
  expect(catchupChats).toEqual(layoutChats);
  expect(JSON.stringify(trace.instant.mock.calls)).not.toMatch(/private-chat|private-host/);
  disposeConnectBudget(budget);
});

test("cached A cannot become ready at catch-up B before a new committed layout observation", () => {
  const budget = beginConnectBudget("private-host");
  const observer = vi.fn();
  const unsubscribe = observeConnectCatchUp(budget, "private-chat", observer);
  startConnectStage(budget, "history_catchup", "private-chat");
  // A was measured while the fetch for B was outstanding.
  markFirstContentLayout(budget, "private-chat", true, true);
  expect(
    trace.instant.mock.calls.some(([name]) => name === "amble.connect.content_layout_ready"),
  ).toBe(false);
  endConnectStage(budget, "history_catchup", "success", "private-chat");
  expect(observer).toHaveBeenCalledTimes(1);
  expect(
    trace.instant.mock.calls.filter(([name]) => name === "amble.connect.content_layout_ready"),
  ).toHaveLength(0);
  // The viewport calls this only from a native measure after its B render commits.
  markFirstContentLayout(budget, "private-chat", true, true);
  expect(
    trace.instant.mock.calls.filter(([name]) => name === "amble.connect.content_layout_ready"),
  ).toHaveLength(1);
  unsubscribe();
  disposeConnectBudget(budget);
});

test("pending layout never crosses failure, supersession or missing eligibility", () => {
  const old = beginConnectBudget("private-host");
  startConnectStage(old, "history_catchup", "private-chat");
  markFirstContentLayout(old, "private-chat", true, true);
  markFirstContentLayout(old, "private-chat", true, false);
  markFirstContentLayout(old, "private-chat", false, true);
  endConnectStage(old, "history_catchup", "failure", "private-chat");
  expect(
    trace.instant.mock.calls.some(([name]) => name === "amble.connect.content_layout_ready"),
  ).toBe(false);
  markFirstContentLayout(old, "private-chat", true, true);
  const next = beginConnectBudget("private-host");
  endConnectStage(old, "history_catchup", "success", "private-chat");
  endConnectStage(next, "history_catchup", "no_fetch", "private-chat");
  expect(
    trace.instant.mock.calls.some(([name]) => name === "amble.connect.content_layout_ready"),
  ).toBe(false);
  disposeConnectBudget(next);
});

test("failed catch-up cannot authorize a stale measured layout before a retry succeeds", () => {
  const budget = beginConnectBudget("private-host");
  startConnectStage(budget, "history_catchup", "private-chat");
  markFirstContentLayout(budget, "private-chat", true, true);
  endConnectStage(budget, "history_catchup", "failure", "private-chat");
  startConnectStage(budget, "history_catchup", "private-chat");
  endConnectStage(budget, "history_catchup", "success", "private-chat");
  expect(
    trace.instant.mock.calls.some(([name]) => name === "amble.connect.content_layout_ready"),
  ).toBe(false);
  disposeConnectBudget(budget);
});

test("stale attempts and unmounted observers cannot notify or mark a newer chat", () => {
  const old = beginConnectBudget("private-host");
  const oldObserver = vi.fn();
  const stopOld = observeConnectCatchUp(old, "private-chat", oldObserver);
  startConnectStage(old, "history_catchup", "private-chat");
  markFirstContentLayout(old, "private-chat", true, true);
  const next = beginConnectBudget("private-host");
  endConnectStage(old, "history_catchup", "success", "private-chat");
  markFirstContentLayout(old, "private-chat", true, true);
  expect(oldObserver).not.toHaveBeenCalled();
  const nextObserver = vi.fn();
  const stopNext = observeConnectCatchUp(next, "private-chat", nextObserver);
  stopNext();
  endConnectStage(next, "history_catchup", "no_fetch", "private-chat");
  expect(nextObserver).not.toHaveBeenCalled();
  expect(
    trace.instant.mock.calls.filter(([name]) => name === "amble.connect.content_layout_ready"),
  ).toHaveLength(0);
  stopOld();
  disposeConnectBudget(next);
});

test("a replacement catch-up revokes readiness while its newer content is pending", () => {
  const budget = beginConnectBudget("private-host");
  endConnectStage(budget, "history_catchup", "no_fetch", "private-chat");
  startConnectStage(budget, "history_catchup", "private-chat");
  markFirstContentLayout(budget, "private-chat", true, true);
  expect(
    trace.instant.mock.calls.filter(([name]) => name === "amble.connect.content_layout_ready"),
  ).toHaveLength(0);
  endConnectStage(budget, "history_catchup", "success", "private-chat");
  markFirstContentLayout(budget, "private-chat", true, true);
  expect(
    trace.instant.mock.calls.filter(([name]) => name === "amble.connect.content_layout_ready"),
  ).toHaveLength(1);
  disposeConnectBudget(budget);
});
