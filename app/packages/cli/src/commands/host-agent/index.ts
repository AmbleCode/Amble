import { randomUUID } from "node:crypto";
import { Command } from "commander";
import type {
  CrossHostAgentOperation,
  CrossHostAgentResult,
} from "@getpaseo/protocol/cross-host-agent-bridge";
import {
  CrossHostAgentGrantSchema,
  CrossHostAgentPermissionResponseSchema,
} from "@getpaseo/protocol/cross-host-agent-bridge";
import {
  withOutput,
  type SingleResult,
  type OutputSchema,
  type CommandOptions,
} from "../../output/index.js";
import { addJsonOption, addLocalDaemonOptions } from "../../utils/command-options.js";
import { postCrossHostAgentOwner, requestCrossHostAgent } from "./owner-request.js";

type Options = CommandOptions;
const schema: OutputSchema<CrossHostAgentResult> = {
  idField: (item) => item.agentId ?? item.createdWorkspaceId ?? item.requestId,
  columns: [
    { header: "HOST", field: "serverId" },
    { header: "PROJECT", field: "projectId" },
    { header: "WORKSPACE", field: "workspaceId" },
    { header: "CREATED WORKSPACE", field: (item) => item.createdWorkspaceId ?? "-" },
    { header: "AGENT", field: (item) => item.agentId ?? "-" },
    { header: "STATUS", field: "status" },
    { header: "AGENT STATUS", field: (item) => item.agentStatus ?? "-" },
    {
      header: "RESULT",
      field: (item) => item.finalText ?? item.code ?? item.permissionRequestId ?? "-",
    },
  ],
};

function permissionResponse(input: unknown) {
  try {
    return CrossHostAgentPermissionResponseSchema.parse(JSON.parse(String(input)));
  } catch {
    throw {
      code: "CROSS_HOST_PERMISSION_RESPONSE_INVALID",
      message:
        "Provide a bounded permission response JSON object with an explicit allow or deny decision.",
    };
  }
}

function createOptions(options: Options) {
  return {
    ...(options.title !== undefined ? { title: String(options.title) } : {}),
    ...(options.model !== undefined || options.mode !== undefined || options.thinking !== undefined
      ? {
          settings: {
            ...(options.model !== undefined ? { model: String(options.model) } : {}),
            ...(options.mode !== undefined ? { modeId: String(options.mode) } : {}),
            ...(options.thinking !== undefined
              ? { thinkingOptionId: String(options.thinking) }
              : {}),
          },
        }
      : {}),
  };
}

async function run(
  operation: Exclude<CrossHostAgentOperation, "discover">,
  agentId: string | undefined,
  prompt: string | undefined,
  options: Options,
): Promise<SingleResult<CrossHostAgentResult>> {
  if (options.daemonTarget.kind !== "instance")
    throw { code: "CROSS_HOST_LOCAL_OWNER_REQUIRED", message: "Use a local desktop home." };
  const result = await requestCrossHostAgent(options.daemonTarget.home, {
    requestId: options.requestId ? String(options.requestId) : randomUUID(),
    operation,
    serverId: String(options.server),
    projectId: String(options.project),
    workspaceId: String(options.workspace),
    ...(agentId ? { agentId } : {}),
    ...(prompt ? { prompt } : {}),
    ...(options.provider ? { provider: String(options.provider) } : {}),
    ...(options.timeout ? { timeoutMs: Number(options.timeout) } : {}),
    ...(operation === "create" ? createOptions(options) : {}),
    ...(operation === "send" && options.activeTurnBehavior !== undefined
      ? { activeTurnBehavior: String(options.activeTurnBehavior) as "steer" | "interrupt" }
      : {}),
    ...(operation === "inspect" && options.includeContext ? { includeContext: true } : {}),
    ...(operation === "inspect" && options.includePendingRequests
      ? { includePendingRequests: true }
      : {}),
    ...(operation === "respond"
      ? {
          permissionRequestId: String(options.permissionRequestId),
          response: permissionResponse(options.response),
        }
      : {}),
    ...(operation === "create_workspace"
      ? {
          workspaceOptions: {
            ...(options.title ? { title: String(options.title) } : {}),
            ...(options.newBranch ? { branchName: String(options.newBranch) } : {}),
            ...(options.base ? { baseBranch: String(options.base) } : {}),
          },
        }
      : {}),
  });
  return { type: "single", data: result, schema };
}

function common(command: Command): Command {
  return addLocalDaemonOptions(
    addJsonOption(
      command
        .requiredOption("--server <server-id>", "Connected target host ID")
        .requiredOption("--project <project-id>", "Approved target project ID")
        .requiredOption("--workspace <workspace-id>", "Approved target workspace ID"),
    ),
  );
}

export function createHostAgentCommand(): Command {
  const root = new Command("host-agent").description(
    "Delegate to a connected computer through this desktop owner",
  );
  addLocalDaemonOptions(
    addJsonOption(
      root
        .command("discover")
        .description(
          "List connected computers, approved workspaces and candidate agents without starting work; use --json for the catalog",
        )
        .option("--server <server-id>")
        .option("--project <project-id>")
        .option("--workspace <workspace-id>")
        .option("--limit <count>")
        .option("--include-background")
        .option("--host-offset <offset>")
        .option("--workspace-cursor <cursor>")
        .option("--agent-cursor <cursor>"),
    ),
  ).action(
    withOutput(async (options: Options, _command: Command) => {
      if (options.daemonTarget.kind !== "instance")
        throw new Error("CROSS_HOST_LOCAL_OWNER_REQUIRED");
      const result = await requestCrossHostAgent(options.daemonTarget.home, {
        requestId: randomUUID(),
        operation: "discover",
        ...(options.server !== undefined ? { serverId: String(options.server) } : {}),
        ...(options.project !== undefined ? { projectId: String(options.project) } : {}),
        ...(options.workspace !== undefined ? { workspaceId: String(options.workspace) } : {}),
        ...(options.limit !== undefined ? { limit: Number(options.limit) } : {}),
        ...(options.includeBackground ? { includeBackground: true } : {}),
        ...(options.hostOffset !== undefined ? { hostOffset: Number(options.hostOffset) } : {}),
        ...(options.workspaceCursor !== undefined
          ? { workspaceCursor: String(options.workspaceCursor) }
          : {}),
        ...(options.agentCursor !== undefined ? { agentCursor: String(options.agentCursor) } : {}),
      });
      return { type: "single" as const, data: result, schema };
    }),
  );
  common(
    root
      .command("inspect")
      .argument("<agent-id>")
      .option("--include-context", "Read bounded recent task messages for candidate selection")
      .option(
        "--include-pending-requests",
        "Read pending approvals and questions; use --json for details",
      ),
  ).action(
    withOutput((agentId: string, options: Options, _command: Command) =>
      run("inspect", agentId, undefined, options),
    ),
  );
  common(
    root
      .command("respond")
      .description(
        "Answer one exact pending request on a connected computer through its existing permission owner",
      )
      .argument("<agent-id>")
      .argument("<permission-request-id>")
      .requiredOption(
        "--response <json>",
        "Explicit decision/action or complete question answers as JSON",
      )
      .option(
        "--request-id <uuid>",
        "Reuse the returned request ID after an unknown response outcome",
      ),
  ).action(
    withOutput(
      (agentId: string, permissionRequestId: string, options: Options, _command: Command) =>
        run("respond", agentId, undefined, { ...options, permissionRequestId }),
    ),
  );
  common(
    root
      .command("send")
      .argument("<agent-id>")
      .argument("<prompt>")
      .option(
        "--active-turn-behavior <behavior>",
        "steer preserves running work; interrupt replaces it",
      ),
  ).action(
    withOutput((agentId: string, prompt: string, options: Options, _command: Command) =>
      run("send", agentId, prompt, options),
    ),
  );
  common(
    root
      .command("create-workspace")
      .description(
        "Create a fresh worktree in the connected target project; --workspace is an existing project workspace, no agent inspection is required",
      )
      .option("--title <title>")
      .option("--new-branch <name>")
      .option("--base <ref>")
      .option("--request-id <uuid>", "Reuse a returned request ID after an unknown result"),
  ).action(
    withOutput((options: Options, _command: Command) =>
      run("create_workspace", undefined, undefined, options),
    ),
  );
  common(
    root
      .command("create")
      .argument("<prompt>")
      .requiredOption("--provider <provider>")
      .option("--title <title>")
      .option("--model <model>")
      .option("--mode <mode>")
      .option("--thinking <thinking-option>"),
  ).action(
    withOutput((prompt: string, options: Options, _command: Command) =>
      run("create", undefined, prompt, options),
    ),
  );
  common(root.command("wait").argument("<agent-id>").option("--timeout <milliseconds>")).action(
    withOutput((agentId: string, options: Options, _command: Command) =>
      run("wait", agentId, undefined, options),
    ),
  );
  common(root.command("cancel").argument("<agent-id>")).action(
    withOutput((agentId: string, options: Options, _command: Command) =>
      run("cancel", agentId, undefined, options),
    ),
  );
  const grantSchema: OutputSchema<{ callerAgentId: string; status: string }> = {
    idField: "callerAgentId",
    columns: [
      { header: "CALLER", field: "callerAgentId" },
      { header: "STATUS", field: "status" },
    ],
  };
  common(
    root
      .command("grant")
      .requiredOption("--caller <agent-id>", "Original local caller agent")
      .requiredOption("--source-workspace <workspace-id>", "Original local workspace")
      .requiredOption("--operations <names>", "Comma-separated operations")
      .option("--expires-minutes <minutes>", "Grant lifetime, at most 1440 minutes", "60"),
  ).action(
    withOutput(async (options: Options, _command: Command) => {
      if (options.daemonTarget.kind !== "instance")
        throw new Error("CROSS_HOST_LOCAL_OWNER_REQUIRED");
      const grant = CrossHostAgentGrantSchema.parse({
        callerAgentId: String(options.caller),
        sourceWorkspaceId: String(options.sourceWorkspace),
        serverId: String(options.server),
        projectId: String(options.project),
        workspaceId: String(options.workspace),
        operations: String(options.operations)
          .split(",")
          .map((value) => value.trim()),
        expiresAt: Date.now() + Number(options.expiresMinutes) * 60_000,
      });
      await postCrossHostAgentOwner(options.daemonTarget.home, "/approve-agent", grant);
      return {
        type: "single" as const,
        data: { callerAgentId: grant.callerAgentId, status: "approved" },
        schema: grantSchema,
      };
    }),
  );
  addLocalDaemonOptions(
    addJsonOption(
      root
        .command("revoke-grant")
        .requiredOption("--caller <agent-id>", "Original local caller agent"),
    ),
  ).action(
    withOutput(async (options: Options, _command: Command) => {
      if (options.daemonTarget.kind !== "instance")
        throw new Error("CROSS_HOST_LOCAL_OWNER_REQUIRED");
      const callerAgentId = String(options.caller);
      await postCrossHostAgentOwner(options.daemonTarget.home, "/revoke-agent", { callerAgentId });
      return {
        type: "single" as const,
        data: { callerAgentId, status: "revoked" },
        schema: grantSchema,
      };
    }),
  );
  return root;
}
