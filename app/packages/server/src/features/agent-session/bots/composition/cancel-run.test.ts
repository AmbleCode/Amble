import { expect, test } from "vitest";
import { cancelBotsAgentRun } from "./cancel-run.js";

const failing = async () => {
  throw new Error("Unknown agent");
};

test("an unloaded conversation has no run to stop", async () => {
  await expect(
    cancelBotsAgentRun({ cancelAgentRun: failing, getAgent: () => null }, "agent"),
  ).resolves.toBeUndefined();
});

test("a loaded conversation that cannot be stopped still fails", async () => {
  await expect(
    cancelBotsAgentRun({ cancelAgentRun: failing, getAgent: () => ({}) as never }, "agent"),
  ).rejects.toThrow("Unknown agent");
});
