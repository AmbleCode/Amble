import type { Command } from "commander";
import type {
  ToolApprovalRulesOperation,
  ToolApprovalRulesResult,
} from "@getpaseo/protocol/tool-approval-rules";
import { describe, expect, it, vi } from "vitest";
import { createRulesCommands, type ApprovalRulesClient } from "./rules.js";

const command = {} as Command;

function fake(result: ToolApprovalRulesResult) {
  const run = vi.fn(async (_operation: ToolApprovalRulesOperation) => ({ result }));
  const close = vi.fn(async () => {});
  const client: ApprovalRulesClient = { approvalRules: { run }, close };
  return { run, close, commands: createRulesCommands(async () => client) };
}

const snapshot = {
  fileState: "ok" as const,
  rules: [{ rule: "send_*", verb: "ask" as const }],
  expired: [
    {
      agentId: "agent-1",
      requestId: "req-1",
      tool: "x",
      invocation: "x {}",
      proposal: "x",
      expiredAt: 1,
    },
  ],
};

describe("permit rules", () => {
  it("lists the rules and the prompts that can still be saved", async () => {
    const { commands, close } = fake({ op: "list", snapshot });
    const out = await commands.list({}, command);
    expect(out.data).toEqual([
      { rule: "send_*", verb: "ask", state: "" },
      { rule: "x", verb: "allow?", state: "expired: amble permit save-rule agent-1 req-1" },
    ]);
    expect(close).toHaveBeenCalled();
  });

  it("refuses an unknown verb without calling the host", async () => {
    const { commands, run } = fake({ op: "list", snapshot });
    await expect(commands.set("x", "maybe", {}, command)).rejects.toMatchObject({
      code: "INVALID_VERB",
    });
    expect(run).not.toHaveBeenCalled();
  });

  it("sends the call's arguments for a dry run and shows the verdict", async () => {
    const { commands, run } = fake({
      op: "test",
      result: {
        tool: "send_email",
        invocation: 'send_email {"to":"a@b.example"}',
        verdict: "deny",
        decidingRules: ["send_*"],
        matched: [{ rule: "send_*", verb: "deny" }],
        detail: "blocked",
      },
    });
    const out = await commands.test("send_email", { args: '{"to":"a@b.example"}' }, command);
    expect(run).toHaveBeenCalledWith({
      op: "test",
      tool: "send_email",
      args: { to: "a@b.example" },
    });
    expect(out.data).toMatchObject({ verdict: "deny", decidingRules: "send_*" });
  });

  it("rejects --args that is not a JSON object", async () => {
    const { commands } = fake({ op: "list", snapshot });
    await expect(commands.test("x", { args: "[1]" }, command)).rejects.toMatchObject({
      code: "INVALID_ARGS",
    });
  });

  it("reports the save status", async () => {
    const { commands } = fake({ op: "save_expired", status: "saved", rule: "x", snapshot });
    expect((await commands.saveExpired("agent-1", "req-1", {}, command)).data).toEqual({
      status: "saved",
      rule: "x",
    });
  });
});
