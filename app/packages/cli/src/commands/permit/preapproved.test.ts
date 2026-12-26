import type { Command } from "commander";
import { describe, expect, it, vi } from "vitest";
import { createPreapprovedCommand, type PreapprovedClient } from "./preapproved.js";

const command = {} as Command;
function fake(payload: Awaited<ReturnType<PreapprovedClient["preapprovedChats"]["run"]>>) {
  const run = vi.fn(async () => payload);
  const close = vi.fn(async () => {});
  return {
    run,
    close,
    runCommand: createPreapprovedCommand(async () => ({ preapprovedChats: { run }, close })),
  };
}

describe("permit preapproved", () => {
  it("lists what was skipped and what a capped list left out", async () => {
    const { runCommand, run } = fake({
      requestId: "q",
      report: {
        agentId: "a",
        enabled: true,
        items: [{ kind: "command", target: "ls", at: 1 }],
        total: 3,
      },
    });
    const out = await runCommand("a", undefined, {}, command);
    expect(run).toHaveBeenCalledWith({ op: "get", agentId: "a" });
    expect(out.data.map((row) => row.target)).toEqual(["ls", "and 2 earlier item(s) not kept"]);
  });

  it("turns it on and says when the chat's mode never asks", async () => {
    const { runCommand, run } = fake({
      requestId: "q",
      report: { agentId: "a", enabled: false, items: [], total: 0 },
      refused: "mode_too_open",
    });
    await expect(runCommand("a", "on", {}, command)).rejects.toMatchObject({
      code: "PREAPPROVED_REFUSED",
    });
    expect(run).toHaveBeenCalledWith({ op: "set", agentId: "a", enabled: true });
  });

  it("rejects an unknown action before calling the host", async () => {
    const { runCommand, run } = fake({
      requestId: "q",
      report: { agentId: "a", enabled: false, items: [], total: 0 },
    });
    await expect(runCommand("a", "maybe", {}, command)).rejects.toMatchObject({
      code: "INVALID_ACTION",
    });
    expect(run).not.toHaveBeenCalled();
  });
});
