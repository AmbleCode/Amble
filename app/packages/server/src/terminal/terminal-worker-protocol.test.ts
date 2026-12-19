// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import {
  classifyTerminalWorkerProtocol,
  isUnsupportedForWorkerProtocol,
  TERMINAL_WORKER_PROTOCOL_VERSION,
} from "./terminal-worker-protocol.js";

describe("classifyTerminalWorkerProtocol", () => {
  it("rejects the unreleased cell protocol without a draining adapter", () => {
    expect(classifyTerminalWorkerProtocol(1, 2)).toBe("obsolete");
    expect(classifyTerminalWorkerProtocol(2, 3)).toBe("obsolete");
    expect(classifyTerminalWorkerProtocol(3, 4)).toBe("obsolete");
    expect(classifyTerminalWorkerProtocol(4, 5)).toBe("obsolete");
  });
  it.each([
    [8, "current"],
    [7, "previous"],
    [6, "obsolete"],
    [5, "obsolete"],
    [4, "obsolete"],
    [-1, "obsolete"],
    [9, "newer"],
    // A version this daemon cannot read comes from an Amble it does not know.
    ["8", "newer"],
    [4.5, "newer"],
    [Number.NaN, "newer"],
    [undefined, "newer"],
  ])("a worker reporting %s to a daemon at 8 is %s", (reported, fit) => {
    expect(classifyTerminalWorkerProtocol(reported, 8)).toBe(fit);
  });
});

it("drains v7 terminals while v8 adds terminal activity explain", () => {
  expect(TERMINAL_WORKER_PROTOCOL_VERSION).toBe(8);
  expect(classifyTerminalWorkerProtocol(7)).toBe("previous");
  expect(classifyTerminalWorkerProtocol(6)).toBe("obsolete");
});

it("drops v7 palette updates for draining v6 workers while keeping other sends", () => {
  const palette = {
    type: "palette" as const,
    defaultColors: { foreground: "#1a1a1e", background: "#ffffff" },
  };
  expect(isUnsupportedForWorkerProtocol({ type: "send", message: palette }, 6)).toBe(true);
  expect(isUnsupportedForWorkerProtocol({ type: "send", message: palette }, 7)).toBe(false);
  expect(isUnsupportedForWorkerProtocol({ type: "send", message: palette }, 8)).toBe(false);
  expect(
    isUnsupportedForWorkerProtocol({ type: "send", message: { type: "input", data: "hi" } }, 6),
  ).toBe(false);
  expect(
    isUnsupportedForWorkerProtocol(
      { type: "send", message: { type: "resize", rows: 24, cols: 80 } },
      6,
    ),
  ).toBe(false);
});
