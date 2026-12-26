// Per-tool approval rules from the command line (ADR-0452). Based on Hermes Agent
// hermes_cli/approvals_test.py (MIT, Copyright (c) 2025 Nous Research) for `permit test`.
import type { Command } from "commander";
import type {
  ToolApprovalRulesOperation,
  ToolApprovalRulesResult,
  ToolApprovalRulesSnapshot,
  ToolApprovalVerb,
} from "@getpaseo/protocol/tool-approval-rules";
import { connectToDaemon } from "../../utils/client.js";
import type {
  CommandError,
  CommandOptions,
  ListResult,
  OutputSchema,
  SingleResult,
} from "../../output/index.js";

export interface ApprovalRulesClient {
  approvalRules: {
    run(operation: ToolApprovalRulesOperation): Promise<{ result: ToolApprovalRulesResult }>;
  };
  close(): Promise<void>;
}
export type ApprovalRulesConnector = (
  options: Parameters<typeof connectToDaemon>[0],
) => Promise<ApprovalRulesClient>;

export interface RulesCommandOptions extends CommandOptions {
  host?: string;
}

export interface RuleRow {
  rule: string;
  verb: string;
  state: string;
}

export const ruleRowSchema: OutputSchema<RuleRow> = {
  idField: "rule",
  columns: [
    { header: "VERB", field: "verb", width: 8 },
    { header: "RULE", field: "rule", width: 60 },
    { header: "STATE", field: "state", width: 24 },
  ],
};

async function call(
  options: RulesCommandOptions,
  operation: ToolApprovalRulesOperation,
  connect: ApprovalRulesConnector,
): Promise<ToolApprovalRulesResult> {
  const client = await connect({ target: options.daemonTarget });
  try {
    return (await client.approvalRules.run(operation)).result;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const error: CommandError = { code: "APPROVAL_RULES_FAILED", message };
    throw error;
  } finally {
    await client.close().catch(() => {});
  }
}

function rows(snapshot: ToolApprovalRulesSnapshot): ListResult<RuleRow> {
  const data: RuleRow[] = snapshot.rules.map((entry) => ({
    rule: entry.rule,
    verb: entry.verb,
    state: "",
  }));
  for (const expired of snapshot.expired) {
    data.push({
      rule: expired.proposal,
      verb: "allow?",
      state: `expired: amble permit save-rule ${expired.agentId} ${expired.requestId}`,
    });
  }
  if (snapshot.fileState === "unreadable") {
    data.unshift({
      rule: "(rules file cannot be read; matching calls are blocked)",
      verb: "!",
      state: "",
    });
  }
  return { type: "list", data, schema: ruleRowSchema };
}

function snapshotOf(result: ToolApprovalRulesResult): ToolApprovalRulesSnapshot {
  if ("snapshot" in result) return result.snapshot;
  const error: CommandError = { code: "APPROVAL_RULES_UNEXPECTED", message: "Unexpected answer" };
  throw error;
}

export function createRulesCommands(connect: ApprovalRulesConnector = connectToDaemon as never) {
  return {
    async list(options: RulesCommandOptions, _command: Command): Promise<ListResult<RuleRow>> {
      return rows(snapshotOf(await call(options, { op: "list" }, connect)));
    },
    async set(
      rule: string,
      verb: string,
      options: RulesCommandOptions,
      _command: Command,
    ): Promise<ListResult<RuleRow>> {
      if (verb !== "allow" && verb !== "ask" && verb !== "deny") {
        const error: CommandError = {
          code: "INVALID_VERB",
          message: `${verb} is not one of allow, ask, deny`,
        };
        throw error;
      }
      const result = await call(
        options,
        { op: "put", rule, verb: verb as ToolApprovalVerb },
        connect,
      );
      return rows(snapshotOf(result));
    },
    async remove(
      rule: string,
      options: RulesCommandOptions,
      _command: Command,
    ): Promise<ListResult<RuleRow>> {
      return rows(snapshotOf(await call(options, { op: "remove", rule }, connect)));
    },
    async test(
      tool: string,
      options: RulesCommandOptions & { args?: string },
      _command: Command,
    ): Promise<SingleResult<TestRow>> {
      let args: Record<string, unknown> | undefined;
      if (options.args !== undefined) {
        try {
          const parsed: unknown = JSON.parse(options.args);
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
          args = parsed as Record<string, unknown>;
        } catch {
          const error: CommandError = {
            code: "INVALID_ARGS",
            message: '--args must be a JSON object such as \'{"to":"a@b.example"}\'',
          };
          throw error;
        }
      }
      const result = await call(options, { op: "test", tool, ...(args ? { args } : {}) }, connect);
      if (result.op !== "test") throw new Error("Unexpected answer");
      const { result: verdict } = result;
      return {
        type: "single",
        data: {
          verdict: verdict.verdict,
          invocation: verdict.invocation,
          decidingRules: verdict.decidingRules.join(", ") || "-",
          detail: verdict.detail,
        },
        schema: testSchema,
      };
    },
    async saveExpired(
      agentId: string,
      requestId: string,
      options: RulesCommandOptions,
      _command: Command,
    ): Promise<SingleResult<SaveRow>> {
      const result = await call(
        options,
        { op: "save_expired", agentId, expiredRequestId: requestId },
        connect,
      );
      if (result.op !== "save_expired") throw new Error("Unexpected answer");
      return {
        type: "single",
        data: { status: result.status, rule: result.rule ?? "-" },
        schema: saveSchema,
      };
    },
  };
}

export interface TestRow {
  verdict: string;
  invocation: string;
  decidingRules: string;
  detail: string;
}
const testSchema: OutputSchema<TestRow> = {
  idField: "verdict",
  columns: [
    { header: "VERDICT", field: "verdict" },
    { header: "CALL", field: "invocation" },
    { header: "DECIDED BY", field: "decidingRules" },
    { header: "WHAT HAPPENS", field: "detail" },
  ],
};
export interface SaveRow {
  status: string;
  rule: string;
}
const saveSchema: OutputSchema<SaveRow> = {
  idField: "status",
  columns: [
    { header: "STATUS", field: "status" },
    { header: "RULE", field: "rule" },
  ],
};

export const permitRules = createRulesCommands();
