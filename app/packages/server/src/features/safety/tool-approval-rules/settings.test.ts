import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import type { ToolApprovalRulesRequest } from "@getpaseo/protocol/tool-approval-rules";
import { handleToolApprovalRulesRequest } from "./settings.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function run(
  operation: ToolApprovalRulesRequest["operation"],
  canManage = true,
  home?: string,
) {
  const dir = home ?? mkdtempSync(path.join(os.tmpdir(), "rules-rpc-"));
  if (!home) dirs.push(dir);
  const sent: unknown[] = [];
  await handleToolApprovalRulesRequest(
    { type: "approval.rules.request", requestId: "q", operation },
    { home: dir, canManage: () => canManage, emit: (message) => sent.push(message) },
  );
  return { sent, dir };
}

describe("approval.rules RPC", () => {
  it("refuses a caller that is not the owner", async () => {
    const { sent } = await run({ op: "put", rule: "x", verb: "deny" }, false);
    expect(sent).toMatchObject([
      { type: "rpc_error", payload: { code: "TOOL_APPROVAL_RULES_DENIED" } },
    ]);
  });

  it("puts, lists, tests and removes a rule", async () => {
    const first = await run({ op: "put", rule: "send*(to=*@x.example)", verb: "deny" });
    expect(first.sent).toMatchObject([
      { type: "approval.rules.response", payload: { result: { op: "put" } } },
    ]);
    const test = await run(
      { op: "test", tool: "send_email", args: { to: "a@x.example" } },
      true,
      first.dir,
    );
    expect(test.sent).toMatchObject([
      { payload: { result: { op: "test", result: { verdict: "deny" } } } },
    ]);
    const removed = await run({ op: "remove", rule: "send*(to=*@x.example)" }, true, first.dir);
    expect(removed.sent).toMatchObject([
      { payload: { result: { op: "remove", snapshot: { fileState: "ok", rules: [] } } } },
    ]);
  });

  it("reports an invalid rule without saving", async () => {
    const { sent } = await run({ op: "put", rule: "bad(", verb: "ask" });
    expect(sent).toMatchObject([
      { type: "rpc_error", payload: { code: "TOOL_APPROVAL_RULES_INVALID" } },
    ]);
  });

  it("reports an unknown expired request", async () => {
    const { sent } = await run({ op: "save_expired", agentId: "a", expiredRequestId: "zz" });
    expect(sent).toMatchObject([
      { payload: { result: { op: "save_expired", status: "unknown" } } },
    ]);
  });
});
