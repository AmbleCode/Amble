import { z } from "zod";
import type {
  AmbleToolConfig,
  AmbleToolExecutionContext,
  AmbleToolResult,
} from "../../../server/agent/tools/types.js";
import { NUDGE_REACTIONS, type NudgeOutcome, type ProactiveNudges } from "./service.js";

export interface RegisterProactiveNudgeToolOptions {
  registerTool: (
    name: string,
    config: AmbleToolConfig,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Inputs are validated by the catalog.
    handler: (input: any, context: AmbleToolExecutionContext) => Promise<AmbleToolResult>,
  ) => void;
  service: Pick<ProactiveNudges, "consider" | "react">;
  resolveCallerAgent: () => { id: string } | null;
}

const MESSAGES: Record<NudgeOutcome["status"], string> = {
  delivered: "The nudge was shown in this chat. Wait for the person's reply; do not send it again.",
  held: "The nudge is held because of quiet hours or because the person is chatting. The host shows it by itself later; do not send it again.",
  awaiting_person:
    "This matter is already waiting for the person's reply. Do not repeat the nudge.",
  unchanged: "Nothing changed since the last nudge for this matter. Do not repeat it.",
  dismissed: "The person dismissed this matter. Do not nudge about it again.",
  withheld:
    "The second model held this nudge. The person sees it with the reason; do not send it again.",
  not_ready:
    "Nothing was sent. Provide the concrete need, fresh evidence and what you prepared first.",
  stale_evidence:
    "Nothing was sent. The evidence is stale; check the current state again before nudging.",
  failed: "The nudge could not be shown in this chat. Do not retry immediately.",
};

function text(outcome: NudgeOutcome): AmbleToolResult {
  const detail =
    "reason" in outcome ? outcome.reason : outcome.status === "held" ? outcome.until : "";
  return {
    content: [{ type: "text", text: `${MESSAGES[outcome.status]}${detail ? ` (${detail})` : ""}` }],
    structuredContent: { ok: outcome.status === "delivered", ...outcome },
  };
}

export function registerProactiveNudgeTool(options: RegisterProactiveNudgeToolOptions): void {
  options.registerTool(
    "send_nudge",
    {
      title: "Send a prepared nudge",
      description:
        "Show one prepared reminder or check-in in this chat after verifying a concrete open need. " +
        "Only call this when something actually needs the person and the evidence is fresh; do the private preparation first. " +
        "The host enforces quiet hours, waits while the person is chatting, never repeats an unanswered nudge, and skips unchanged evidence. " +
        "This is not a periodic status message and it never sends external messages, email or chat posts.",
      inputSchema: {
        title: z.string().trim().min(1).max(160).describe("One short matter title."),
        evidenceKey: z
          .string()
          .trim()
          .min(1)
          .max(512)
          .describe("Stable identifier for the evidence source, e.g. a file path or record id."),
        evidenceSummary: z
          .string()
          .trim()
          .min(1)
          .max(1200)
          .describe("What you just checked and saw, in plain words."),
        preparation: z
          .string()
          .trim()
          .min(1)
          .max(1200)
          .describe("What you already prepared privately so the person can act immediately."),
        observedAt: z
          .string()
          .trim()
          .min(1)
          .max(64)
          .describe("ISO time you observed the evidence; must be recent."),
        urgent: z
          .boolean()
          .optional()
          .describe(
            "True only for an urgent deadline that should break through quiet hours; not for routine reminders.",
          ),
      },
    },
    async (input) => {
      const caller = options.resolveCallerAgent();
      if (!caller) return text({ status: "not_ready", reason: "send_nudge needs an agent chat" });
      const outcome = await options.service.consider({
        agentId: caller.id,
        title: input.title,
        evidenceKey: input.evidenceKey,
        evidenceSummary: input.evidenceSummary,
        preparation: input.preparation,
        observedAt: input.observedAt,
        ...(input.urgent ? { urgent: true } : {}),
      });
      return text(outcome);
    },
  );
  options.registerTool(
    "record_nudge_reaction",
    {
      title: "Record a reaction to a nudge",
      description:
        "Record what the person made of a nudge or background-look note in this chat, once they " +
        "have said or shown it: used (they acted on it or said yes), known (they already knew), " +
        "outdated (no longer true), no (they do not want it). Never guess from silence.",
      inputSchema: {
        reaction: z.enum(NUDGE_REACTIONS),
        title: z
          .string()
          .trim()
          .min(1)
          .max(160)
          .optional()
          .describe("The nudge's title. Leave out for the latest one in this chat."),
      },
    },
    async (input) => {
      const caller = options.resolveCallerAgent();
      const ok = caller
        ? await options.service.react(caller.id, input.reaction, input.title)
        : false;
      return {
        content: [{ type: "text", text: ok ? "Recorded." : "No such nudge in this chat." }],
        structuredContent: { ok },
      };
    },
  );
}
