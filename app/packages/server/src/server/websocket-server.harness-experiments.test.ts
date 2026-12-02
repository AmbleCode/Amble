import { expect, test, vi } from "vitest";
import { rejectPreparseFrame } from "../features/pairing/session-admission/index.js";

test("raw experimental requests authenticate before inspecting malformed project/settings fields", () => {
  const reply = vi.fn();
  const message = {
    type: "harness_experiment_set_request",
    requestId: "r",
    get projectId(): never {
      throw new Error("must not parse denied input");
    },
    get enabled(): never {
      throw new Error("must not parse denied input");
    },
    get selectionVersion(): never {
      throw new Error("must not parse denied input");
    },
    get harness(): never {
      throw new Error("must not parse denied input");
    },
  };
  const envelope = { type: "session", message };
  const run = (parsed: unknown, session?: { allowsHarnessExperiments: () => boolean }) =>
    rejectPreparseFrame({ parsed, authority: session as never, reply });
  const denied = { allowsHarnessExperiments: () => false };
  expect(run(envelope, denied)).toBe(true);
  expect(reply).toHaveBeenCalledWith(
    expect.objectContaining({
      type: "rpc_error",
      payload: expect.objectContaining({ code: "HARNESS_EXPERIMENT_DENIED" }),
    }),
  );
  expect(run(envelope)).toBe(true);
  const owner = { allowsHarnessExperiments: () => true };
  expect(run(envelope, owner)).toBe(false);
  expect(run({ type: "session", message: { type: "ping" } }, denied)).toBe(false);
});
