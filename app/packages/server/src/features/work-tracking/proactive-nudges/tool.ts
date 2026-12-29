import { z } from "zod";
import type {
  AmbleToolConfig,
  AmbleToolExecutionContext,
  AmbleToolResult,
} from "../../../server/agent/tools/types.js";
import type { NudgeOutcome, ProactiveNudges } from "./service.js";

export interface RegisterProactiveNudgeToolOptions {
  registerTool: (
    name: string,
    config: AmbleToolConfig,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Inputs are validated by the catalog.
    handler: (input: any, context: AmbleToolExecutionContext) => Promise<AmbleToolResult>,
  ) => void;
  service: Pick<ProactiveNudges, "consider">;
  resolveCallerAgent: () => { id: string } | null;
}

const MESSAGES: Record<NudgeOutcome["status"], string> = {
  delivered: "The nudge was shown in this chat. Wait for the person's reply; do not send it again.",
  held: "Quiet hours are on, so nothing was shown, and it will not be sent on its own. After quiet hours end, check the evidence again and call send_nudge again if the matter is still open.",
  awaiting_person:
    "This matter is already waiting for the person's reply. Do not repeat the nudge.",
  unchanged: "Nothing changed since the last nudge for this matter. Do not repeat it.",
  dismissed: "The person dismissed this matter. Do not nudge about it again.",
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
        "The host enforces quiet hours, never repeats an unanswered nudge, and skips unchanged evidence. " +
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
}
