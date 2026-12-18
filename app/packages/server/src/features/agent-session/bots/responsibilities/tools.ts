import { SPACE_ACCESS_NEEDED } from "../pages/access-hint.js";
import { z } from "zod";
import {
  BotResponsibilityCreateRequestSchema,
  BotResponsibilityReportSchema,
  BotResponsibilityRequestIdSchema,
} from "@getpaseo/protocol/bot-responsibilities";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import { BotsResponsibilityError, type BotsResponsibilityAccess } from "./contracts.js";
import type { BotsResponsibilitiesService } from "./service.js";

export interface BotsResponsibilityToolPort {
  service: BotsResponsibilitiesService;
  resolveAccess(callerAgentId: string): Promise<BotsResponsibilityAccess | null>;
}
type Register = (
  name: string,
  config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
  handler: PaseoToolDefinition["handler"],
) => void;
function assertSelfCaller(
  access: BotsResponsibilityAccess | null,
  caller: string,
): asserts access is BotsResponsibilityAccess {
  if (!access || access.actor !== "agent" || access.agentId !== caller)
    throw new BotsResponsibilityError("BOT_RESPONSIBILITY_DENIED");
}
/** Exact canonical self tools. No caller/target/run/owner policy fields are accepted. */
export function registerBotsResponsibilityToolsInScope(
  scope: { callerAgentId?: string; agentSchemas?: boolean; voiceOnly?: boolean },
  port: BotsResponsibilityToolPort | undefined,
  register: Register,
) {
  const caller = scope.callerAgentId;
  if ((!caller && !scope.agentSchemas) || scope.voiceOnly || !port) return;
  const id = z.string().min(1).max(160);
  const revision = z.number().int().safe().positive();
  const common = { id, requestId: BotResponsibilityRequestIdSchema, expectedRevision: revision };
  const definitions = [
    {
      name: "list_bot_responsibilities",
      schema: z.strictObject({}),
      description:
        "Read this exact Bots conversation's responsibilities and next request sequence. No inference or source call starts.",
      kind: "list",
    },
    {
      name: "create_bot_responsibility",
      schema: BotResponsibilityCreateRequestSchema.omit({
        action: true,
        target: true,
        sourceRule: true,
      }),
      description:
        "Save explicitly authorized responsibility in this canonical Bots conversation. Use owner-reviewed sealed source operations, exact current model and bounded wake/expiry budget. Reuse the request sequence on uncertain acknowledgement; never recreate to bypass uncertainty.",
      kind: "create",
    },
    {
      name: "check_bot_responsibility_sources",
      schema: z.strictObject({ id, expectedRevision: revision }),
      description:
        "Collect the host-assigned exact source snapshots for this current reviewed source-rule wake. The host records an initial baseline or unchanged check quietly. A changed decision returns the saved reaction identity and bounded observations; act only under its reviewed objective, then report the actual outcome once. Retry recovers the same actions and cannot repeat an uncertain read.",
      kind: "check",
    },
    {
      name: "report_bot_responsibility",
      schema: z.strictObject({ ...common, report: BotResponsibilityReportSchema }),
      description:
        "Checkpoint actual progress in this host-observed current wake. Quiet keeps history without attention. Final requires complete source coverage and evidence. Needs input, unavailable and unknown stop automatic follow-up; never describe incomplete coverage as success.",
      kind: "report",
    },
    {
      name: "schedule_bot_responsibility_wake",
      schema: z.strictObject({ ...common, nextWakeAt: z.iso.datetime({ offset: true }) }),
      description:
        "Reserve the next bounded follow-up after this exact wake settles with a successful checkpoint. Waiting releases inference. Busy or pending input defers; unknown effects never replay. Source seals and the original model/authority remain required.",
      kind: "next",
    },
  ] as const;
  for (const definition of definitions)
    register(
      definition.name,
      { description: definition.description, inputSchema: definition.schema },
      async (raw, context) => {
        let admitted = false;
        try {
          if (!caller || context.signal?.aborted)
            throw new BotsResponsibilityError("BOT_RESPONSIBILITY_DENIED");
          const access = await port.resolveAccess(caller);
          assertSelfCaller(access, caller);
          admitted = true;
          let result;
          if (definition.kind === "check")
            result = await port.service.checkSourceRule(
              access,
              z.strictObject({ id, expectedRevision: revision }).parse(raw),
              context.signal,
            );
          else if (definition.kind === "report")
            result = await port.service.report(
              access,
              z.strictObject({ ...common, report: BotResponsibilityReportSchema }).parse(raw),
            );
          else if (definition.kind === "next")
            result = await port.service.requestNextWake(
              access,
              z
                .strictObject({ ...common, nextWakeAt: z.iso.datetime({ offset: true }) })
                .parse(raw),
            );
          else {
            const input = definition.schema.parse(raw);
            result = await port.service.executeSelf(access, {
              ...input,
              action: definition.kind === "list" ? "snapshot" : "create",
            });
          }
          const fresh = await port.resolveAccess(caller);
          assertSelfCaller(fresh, caller);
          if (!(await fresh.authorize()) || context.signal?.aborted)
            throw new BotsResponsibilityError("BOT_RESPONSIBILITY_DENIED");
          fresh.assertCurrent();
          const assertDelivery = await port.service.assertSelfDelivery(fresh, result);
          if (context.signal?.aborted)
            throw new BotsResponsibilityError("BOT_RESPONSIBILITY_DENIED");
          fresh.assertCurrent();
          assertDelivery();
          const reply = {
            content: [{ type: "text", text: JSON.stringify(result) }],
            structuredContent: result,
          };
          context.retainOutputGuard?.(reply, () => {
            if (context.signal?.aborted)
              throw new BotsResponsibilityError("BOT_RESPONSIBILITY_DENIED");
            fresh.assertCurrent();
            assertDelivery();
          });
          return reply;
        } catch (error) {
          let code = "BOT_RESPONSIBILITY_UNKNOWN";
          if (error instanceof BotsResponsibilityError) code = error.code;
          else if (error instanceof z.ZodError) code = "BOT_RESPONSIBILITY_INVALID";
          return {
            isError: true,
            content: [
              {
                type: "text",
                // Only a call that was never admitted is about access; later ones are not.
                text:
                  code === "BOT_RESPONSIBILITY_DENIED" && !admitted
                    ? `${code}: ${SPACE_ACCESS_NEEDED}`
                    : code,
              },
            ],
          };
        }
      },
    );
}
