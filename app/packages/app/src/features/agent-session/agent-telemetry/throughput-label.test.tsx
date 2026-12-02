/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { StreamItem } from "@/types/stream";
import { AgentThroughputLabel } from "./throughput-label";

const NOW = new Date("2026-10-26T12:00:04.000Z");
const STARTED_AT = new Date("2026-10-26T12:00:00.000Z");

const state = vi.hoisted(() => ({
  enabled: false,
  turn: null as {
    phase: "open";
    startedAt: Date;
    turnId: string;
    cancellationRequestId: null;
  } | null,
  lastUserMessageAt: null as Date | null,
  lastActivityAt: null as Date | null,
  items: [] as StreamItem[],
}));

vi.mock("@/hooks/use-settings", () => ({
  useAppSettings: () => ({
    settings: { agentTelemetryEnabled: state.enabled },
    updateSettings: vi.fn(),
  }),
}));

vi.mock("@/stores/session-store", () => ({
  useSessionStore: (selector: (snapshot: unknown) => unknown) =>
    selector({
      sessions: {
        host: {
          agents: new Map([
            [
              "agent-1",
              {
                turn: state.turn,
                lastUserMessageAt: state.lastUserMessageAt,
                lastActivityAt: state.lastActivityAt,
              },
            ],
          ]),
          agentStreamTail: new Map([["agent-1", state.items]]),
        },
      },
    }),
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  state.enabled = false;
  state.turn = {
    phase: "open",
    startedAt: STARTED_AT,
    turnId: "turn-1",
    cancellationRequestId: null,
  };
  state.lastUserMessageAt = STARTED_AT;
  state.lastActivityAt = NOW;
  state.items = [
    {
      kind: "assistant_message",
      id: "assistant-1",
      text: "x".repeat(144),
      timestamp: new Date("2026-10-26T12:00:03.000Z"),
    },
  ];
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test("renders nothing while the experiment is off", () => {
  const view = render(<AgentThroughputLabel serverId="host" agentId="agent-1" />);
  expect(view.queryByTestId("agent-throughput-agent-1")).toBeNull();
});

test("shows the estimated rate beside an open turn's stream", () => {
  state.enabled = true;
  const view = render(<AgentThroughputLabel serverId="host" agentId="agent-1" />);
  expect(view.getByTestId("agent-throughput-agent-1").textContent).toBe("~10 tok/s");
});

test("keeps the final rate after the turn finishes", () => {
  state.enabled = true;
  state.turn = null;
  state.lastUserMessageAt = STARTED_AT;
  state.lastActivityAt = new Date("2026-10-26T12:00:02.000Z");
  state.items = [
    {
      kind: "assistant_message",
      id: "assistant-1",
      text: "x".repeat(72),
      timestamp: new Date("2026-10-26T12:00:01.000Z"),
    },
  ];
  const view = render(<AgentThroughputLabel serverId="host" agentId="agent-1" />);
  expect(view.getByTestId("agent-throughput-agent-1").textContent).toBe("~10 tok/s");
});

test("renders nothing when the current or last turn has no streamed text", () => {
  state.enabled = true;
  state.items = [];
  const view = render(<AgentThroughputLabel serverId="host" agentId="agent-1" />);
  expect(view.queryByTestId("agent-throughput-agent-1")).toBeNull();
});
