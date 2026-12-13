import { z } from "zod";
import { AMBLE_TOOL_METADATA } from "../../agent-tools/amble-tool-metadata/index.js";
import { ManagerInputSchema, type ManagerInput } from "@getpaseo/protocol/manager";
import type {
  PaseoToolCatalog,
  PaseoToolDefinition,
  PaseoToolExecutionContext,
  PaseoToolResult,
} from "../../../server/agent/tools/types.js";
import { ManagerService, type ManagerAuthority } from "./service.js";
import { ManagerError } from "./errors.js";
import { ManagerAdaptationInputSchema, type ManagerAdaptationInput } from "./adaptation.js";

export interface ManagerToolPorts {
  service: ManagerService;
  /** Root binds private runtime registration to its current Manager identity and principal. */
  resolveCaller(
    callerAgentId: string,
    requestId: string,
    signal?: AbortSignal,
  ): Promise<{ managerId: string; authority: ManagerAuthority }>;
  assertCallerCurrent(callerAgentId: string): void;
}
const RequestId = z.string().min(1).max(256);
const Empty = z.object({ requestId: RequestId }).strict();
const Action = (action: ManagerInput["action"]) =>
  ManagerInputSchema.options.find((option) => option.shape.action.value === action)!;
function result(value: unknown): PaseoToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value) }], structuredContent: value };
}
interface ToolInput {
  requestId: string;
  input?: ManagerInput;
  sourceIds?: string[];
  taskId?: string;
  cursor?: string;
  adaptation?: ManagerAdaptationInput;
}
interface Bound {
  managerId: string;
  authority: ManagerAuthority;
}

export function createManagerToolCatalog(
  ports: ManagerToolPorts | undefined,
  callerAgentId: string | undefined,
): PaseoToolCatalog {
  const tools = new Map<string, PaseoToolDefinition>();
  const register = (
    name: string,
    description: string,
    schema: z.ZodType<ToolInput>,
    operation: (input: ToolInput, context: Bound) => Promise<unknown>,
  ) => {
    tools.set(name, {
      name,
      description,
      ...AMBLE_TOOL_METADATA,
      inputSchema: schema,
      handler: async (value, delivery) => {
        if (!ports || !callerAgentId) throw new ManagerError("MANAGER_UNAVAILABLE");
        ports.assertCallerCurrent(callerAgentId);
        delivery.signal?.throwIfAborted();
        const input = await schema.parseAsync(value);
        const bound = await ports.resolveCaller(callerAgentId, input.requestId, delivery.signal);
        ports.assertCallerCurrent(callerAgentId);
        bound.authority.assertCurrent();
        if (bound.authority.origin !== "coordinator")
          throw new ManagerError("MANAGER_ACCESS_DENIED");
        if (input.input) {
          const action = input.input;
          if ("managerId" in action && action.managerId !== bound.managerId)
            throw new ManagerError("MANAGER_SCOPE_INVALID");
          if ("taskId" in action)
            ports.service.assertTaskManager(action.taskId, bound.managerId, bound.authority);
        }
        const valueOut = await operation(input, bound);
        ports.assertCallerCurrent(callerAgentId);
        bound.authority.assertCurrent();
        delivery.signal?.throwIfAborted();
        return result(valueOut);
      },
    });
  };
  register(
    "manager_discover_context",
    "Discover authorized project descriptions, selected sources, reusable teams and configured worker resources.",
    Empty,
    async (_, bound) => ports!.service.discoverContext(bound.managerId, bound.authority),
  );
  register(
    "manager_read_selected_sources",
    "Read explicitly selected source IDs through current authorized readers.",
    Empty.extend({ sourceIds: z.array(z.string().min(1).max(256)).min(1).max(12) }),
    async (input, bound) =>
      ports!.service.readSelectedKnowledge(bound.managerId, input.sourceIds!, bound.authority),
  );
  register(
    "manager_inspect_tasks",
    "Inspect current durable task approval and review state.",
    Empty.extend({ cursor: z.string().optional() }),
    async (input, bound) => ports!.service.snapshot(bound.managerId, bound.authority, input.cursor),
  );
  for (const [name, action] of [
    ["manager_propose_task", "propose"],
    ["manager_update_proposal", "updateProposal"],
    ["manager_cancel_task", "cancel"],
  ] as const)
    register(
      name,
      "Submit a bounded proposal or change. Approval remains an explicit user action.",
      Empty.extend({ input: Action(action) }),
      async (input, bound) => ports!.service.handle(input.input!, bound.authority),
    );
  register(
    "manager_dispatch_approved",
    "Continue an already approved immutable task. This tool cannot approve work.",
    Empty.extend({ taskId: z.string().min(1).max(256) }),
    async (input, bound) => {
      ports!.service.assertTaskManager(input.taskId!, bound.managerId, bound.authority);
      await ports!.service.dispatchApproved(input.taskId!, bound.authority);
      return ports!.service.snapshot(bound.managerId, bound.authority);
    },
  );
  for (const name of ["manager_adapt_task", "manager_repair_task"])
    register(
      name,
      "Adjust an approved task within its immutable scope/resources/criteria/limits. Unknown native delivery blocks changes; unchanged output cannot pass a new review. Scope expansion requires a new human-approved proposal.",
      Empty.extend({ adaptation: ManagerAdaptationInputSchema }),
      async (input, bound) => {
        ports!.service.assertTaskManager(
          input.adaptation!.taskId,
          bound.managerId,
          bound.authority,
        );
        const adaptation = input.adaptation!;
        await ports!.service.adaptApproved(adaptation, bound.authority);
        try {
          return await ports!.service.snapshot(bound.managerId, bound.authority);
        } catch (error) {
          if (!(error instanceof ManagerError) || error.code !== "MANAGER_REVISION_CONFLICT") {
            throw error;
          }
          // Dispatch can advance the snapshot while it is being read. The adaptation has committed.
          return {
            status: "accepted",
            taskId: adaptation.taskId,
            executionGeneration: adaptation.expectedGeneration + 1,
            snapshot: "changed",
          };
        }
      },
    );
  return {
    tools,
    getTool: (name) => tools.get(name),
    async executeTool(name, input, context: PaseoToolExecutionContext = {}) {
      const tool = tools.get(name);
      if (!tool) throw new ManagerError("MANAGER_ACCESS_DENIED");
      return tool.handler(input, context);
    },
  };
}
