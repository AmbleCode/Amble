import { z } from "zod";
import type {
  PaseoToolConfig,
  PaseoToolExecutionContext,
  PaseoToolResult,
} from "../tools/types.js";
import { QueuedTaskContractSchema } from "./task-queue-store.js";
import type { TaskQueueService } from "./task-queue-service.js";

export function registerTaskQueueTools(input: {
  service: TaskQueueService;
  register<T>(
    name: string,
    config: PaseoToolConfig,
    handler: (args: T, context: PaseoToolExecutionContext) => Promise<PaseoToolResult>,
  ): void;
  caller(context: PaseoToolExecutionContext): { parentId: string; assertActive(): void };
}): void {
  input.register(
    "queue_agent_tasks",
    {
      title: "Queue agent tasks",
      description:
        "Persist follow-up tasks for your existing child agents. Independent tasks run concurrently with no default ceiling; configured limits queue excess work. Declare dependencies by task ID to wait for their results. Stable request IDs prevent duplicate enqueue. This schedules future work without interrupting current worker turns or requiring this conversation to stay connected. Local managed workers only; current host/project/model permissions are checked again before dispatch.",
      inputSchema: {
        requestId: z.string().min(1).max(128),
        tasks: z.array(QueuedTaskContractSchema).min(1),
      },
    },
    async (args: { requestId: string; tasks: unknown[] }, context) => {
      const caller = input.caller(context);
      const batch = await input.service.enqueue({
        ...args,
        parentId: caller.parentId,
        assertCanEnqueue: caller.assertActive,
      });
      caller.assertActive();
      return { content: [], structuredContent: { batch } };
    },
  );
  input.register(
    "get_queued_agent_tasks",
    {
      title: "Inspect queued agent tasks",
      description:
        "Inspect your saved task graph, leases, dependency results and recovery states without launching or retrying work. Use the last returned batch ID as after to read further pages. An uncertain admitted task requires inspecting its existing agent before any new request.",
      inputSchema: {
        requestId: z.string().min(1).max(128).optional(),
        after: z.string().optional(),
      },
    },
    async (args: { requestId?: string; after?: string }, context) => {
      const caller = input.caller(context);
      const batches = args.requestId
        ? [input.service.store.get(caller.parentId, args.requestId)].filter(
            (batch) => batch !== null,
          )
        : input.service.store.list({ parentId: caller.parentId, after: args.after });
      caller.assertActive();
      return {
        content: [],
        structuredContent: {
          batches,
          nextAfter: args.requestId ? null : (batches.at(-1)?.id ?? null),
        },
      };
    },
  );
  input.register(
    "cancel_queued_agent_tasks",
    {
      title: "Cancel waiting agent tasks",
      description:
        "Cancel tasks that have not begun provider initialization or prompt admission using the revision from get_queued_agent_tasks. Initializing and running agents retain their existing lifecycle; use agent cancellation where supported. Saved contracts and results are retained, including uncertain initialization requiring inspection.",
      inputSchema: {
        requestId: z.string().min(1).max(128),
        revision: z.number().int().nonnegative(),
      },
    },
    async (args: { requestId: string; revision: number }, context) => {
      const caller = input.caller(context);
      const batch = input.service.cancelWaiting(caller.parentId, args.requestId, args.revision);
      caller.assertActive();
      return { content: [], structuredContent: { batch } };
    },
  );
}
