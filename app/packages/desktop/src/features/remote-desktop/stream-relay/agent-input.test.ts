import { describe, expect, it } from "vitest";
import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import { withNativeApproval } from "../../safety/native-approval/index.js";
import { createAgentInput } from "./agent-input.js";
import type { CaptureInputSink } from "./capture-window.js";

const events: StreamInputEvent[] = [
  { kind: "key", key: "Control", down: true },
  { kind: "key", key: "c", down: true },
];

function setup(options: { allowed?: () => boolean; ready?: boolean; deny?: boolean } = {}) {
  const log: string[] = [];
  const sink: CaptureInputSink = {
    startSession: (id) => {
      log.push(`start ${id}`);
      return options.ready ?? true;
    },
    applyInput: (_id, event) => {
      log.push(`apply ${event.kind}`);
      return options.deny
        ? { status: "denied", code: "STREAM_UNAVAILABLE" }
        : { status: "accepted" };
    },
    endSession: (id) => {
      log.push(`end ${id}`);
    },
  };
  const input = createAgentInput({
    sink,
    resolveTarget: (id) =>
      id === "screen:0" ? { screenBounds: { x: 0, y: 0, width: 100, height: 100 } } : null,
    allowed: options.allowed ?? (() => true),
    pause: async () => undefined,
  });
  return { input, log };
}

describe("agent input on a native screen", () => {
  it("binds, applies in order and always unbinds", async () => {
    const { input, log } = setup();
    expect(await input.apply("screen:0", events)).toEqual({ status: "applied" });
    expect(log).toEqual(["start agent-input-1", "apply key", "apply key", "end agent-input-1"]);
  });

  it("unbinds, releasing held keys, when the computer locks part way", async () => {
    let checks = 0;
    const { input, log } = setup({ allowed: () => ++checks < 3 });
    expect(await input.apply("screen:0", events)).toEqual({
      status: "unavailable",
      reason: "locked",
    });
    expect(log).toEqual(["start agent-input-1", "apply key", "end agent-input-1"]);
  });

  it.each([
    ["an unknown screen", {}, "screen:9", "no-source"],
    ["a locked computer", { allowed: () => false }, "screen:0", "locked"],
    ["a refused OS permission", { ready: false }, "screen:0", "permission"],
    ["a refused injection", { deny: true }, "screen:0", "failed"],
  ] as const)("reports %s", async (_label, options, screen, reason) => {
    const { input } = setup(options);
    expect(await input.apply(screen, events)).toEqual({ status: "unavailable", reason });
  });

  it("cannot answer a native permission prompt", async () => {
    const { input, log } = setup();
    let answer: () => void = () => undefined;
    const prompt = withNativeApproval(
      () => new Promise<void>((resolve) => (answer = () => resolve())),
    );
    expect(await input.apply("screen:0", events)).toEqual({
      status: "unavailable",
      reason: "busy",
    });
    expect(log).toEqual([]);
    answer();
    await prompt;
    expect(await input.apply("screen:0", events)).toEqual({ status: "applied" });
  });

  it("stops part way when a permission prompt opens", async () => {
    let answer: () => void = () => undefined;
    let prompt: Promise<void> | undefined;
    let checks = 0;
    const { input, log } = setup({
      allowed: () => {
        // The third check is the one before the second event.
        if (++checks === 3) {
          prompt = withNativeApproval(
            () => new Promise<void>((resolve) => (answer = () => resolve())),
          );
        }
        return true;
      },
    });
    expect(await input.apply("screen:0", events)).toEqual({
      status: "unavailable",
      reason: "busy",
    });
    expect(log).toEqual(["start agent-input-1", "apply key", "end agent-input-1"]);
    answer();
    await prompt;
  });

  it("takes one action at a time", async () => {
    const { input } = setup();
    const first = input.apply("screen:0", events);
    expect(await input.apply("screen:0", events)).toEqual({
      status: "unavailable",
      reason: "busy",
    });
    await first;
  });
});
