import { z } from "zod";
import { TaskContextInputSchema } from "@getpaseo/protocol/agent-engineering";
import type { PaseoToolDefinition } from "../../../server/agent/tools/types.js";
import type { AgentEngineeringToolService, ReadContextInput } from "./service.js";
const id = z.string().min(1).max(200);
const path = z
  .string()
  .min(1)
  .max(500)
  .refine(
    (value) =>
      !/[\\:]/u.test(value) &&
      !Array.from(value).some((character) => {
        const codePoint = character.charCodeAt(0);
        return codePoint <= 31 || codePoint === 127;
      }) &&
      value.split("/").every((part) => part && part !== "." && part !== ".."),
  );
const packet = z.strictObject({
  objective: z.string().trim().min(1).max(4000),
  ownedArea: z.string().trim().min(1).max(1000),
  knownFiles: z.array(path).max(20),
  decisions: z.array(z.string().max(4000)).max(12),
  evidenceNeeded: z.array(z.string().trim().min(1).max(500)).min(1).max(12),
});
const contextInput = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("prepare"), request: TaskContextInputSchema }),
  z.strictObject({ action: z.literal("use"), planId: id }),
]);
const retrievalInput = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("start"), packet }),
  z.strictObject({
    action: z.literal("round"),
    id,
    query: z.string().trim().min(1).max(200),
    channels: z
      .array(z.enum(["lexical", "knowledge", "semantic"]))
      .min(1)
      .max(3),
  }),
  z.strictObject({
    action: z.literal("finish"),
    id,
    unresolved: z.array(z.string().trim().min(1).max(500)).max(12),
  }),
]);
type Register = (
  name: string,
  config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
  handler: PaseoToolDefinition["handler"],
) => void;
/** Native permission/admission owners remain authoritative; these are read/refinement tools. */
export function registerAgentEngineeringToolsInScope(
  scope: { callerAgentId?: string; agentSchemas?: boolean; voiceOnly?: boolean },
  service: AgentEngineeringToolService | undefined,
  register: Register,
) {
  if ((!scope.callerAgentId && !scope.agentSchemas) || scope.voiceOnly || !service) return;
  const definitions = [
    {
      name: "task_context",
      schema: contextInput,
      title: "Task context plan",
      description:
        "Prepare explicit or suggested task context over the authorized Amble skills catalog, then explicitly resolve the source-bound plan. Returns selection reasons, scope, revisions, exclusions and UTF-8 byte estimates. Mandatory host guidance and tool permission stay unchanged. No installation, automatic loading or writes.",
    },
    {
      name: "worker_retrieval",
      schema: retrievalInput,
      title: "Bounded worker context retrieval",
      description:
        "Start your own small assignment packet (objective, owned area, known relative files, selected decisions and evidence needed), then refine narrow queries through existing lexical discovery, selected Knowledge and already-enabled semantic search. At most three rounds, 30 complete cited passages and 24 KiB results. Finish with exact unresolved dependencies; a reached limit never proves the task answerable. No extra agent, root/grant selection, index enablement or writes.",
    },
  ];
  for (const definition of definitions)
    register(
      definition.name,
      {
        title: definition.title,
        description: definition.description,
        inputSchema: definition.schema,
      },
      async (raw, context) => {
        try {
          if (!scope.callerAgentId || context.signal?.aborted)
            throw new Error("AGENT_ENGINEERING_DENIED");
          let input: ReadContextInput;
          if (definition.name === "task_context") {
            const parsed = contextInput.safeParse(raw);
            if (!parsed.success) throw new Error("AGENT_ENGINEERING_INVALID");
            input =
              parsed.data.action === "prepare"
                ? { action: "context.prepare", request: parsed.data.request }
                : { action: "context.use", planId: parsed.data.planId };
          } else {
            const parsed = retrievalInput.safeParse(raw);
            if (!parsed.success) throw new Error("AGENT_ENGINEERING_INVALID");
            if (parsed.data.action === "start")
              input = { action: "retrieval.start", packet: parsed.data.packet };
            else if (parsed.data.action === "round")
              input = { ...parsed.data, action: "retrieval.round" };
            else input = { ...parsed.data, action: "retrieval.finish" };
          }
          const output = await service.execute(scope.callerAgentId, input, context.signal);
          output.assertCurrent();
          context.retainOutputGuard?.(output.result, output.assertCurrent);
          return output.result;
        } catch (error) {
          const message = error instanceof Error ? error.message : "";
          const code = /^(?:AGENT_ENGINEERING|TASK_CONTEXT|WORKER_RETRIEVAL)_[A-Z_]{1,80}$/.test(
            message,
          )
            ? message
            : "AGENT_ENGINEERING_UNAVAILABLE";
          return {
            content: [{ type: "text", text: code }],
            structuredContent: { code },
            isError: true,
          };
        }
      },
    );
}
