import { z } from "zod";
import type {
  AmbleToolConfig,
  AmbleToolExecutionContext,
  AmbleToolResult,
} from "../../../../server/agent/tools/types.js";
import { PROACTIVITY_TOOL } from "./guidance.js";
import {
  ProactivityUpdateSchema,
  type ProactivitySettings,
  type ProactivitySettingsStore,
} from "./settings.js";

export interface RegisterProactivityToolOptions {
  registerTool: (
    name: string,
    config: AmbleToolConfig,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Inputs are validated by the catalog.
    handler: (input: any, context: AmbleToolExecutionContext) => Promise<AmbleToolResult>,
  ) => void;
  store: Pick<ProactivitySettingsStore, "get" | "update">;
}

function result(settings: ProactivitySettings, note: string): AmbleToolResult {
  return {
    content: [{ type: "text", text: `${note}\n${JSON.stringify(settings)}` }],
    structuredContent: { ok: true, settings },
  };
}

export function registerProactivityTool(options: RegisterProactivityToolOptions): void {
  options.registerTool(
    PROACTIVITY_TOOL,
    {
      title: "Read or change proactivity settings",
      description:
        "Read (action get) or change (action update) what the person wants from proactive work: " +
        "whether to look in the background at all (enabled), what they want to hear about, what they " +
        "do not, how they like it, and what they have said you may do without asking. Read it before " +
        "you look on your own or bring up something they did not ask about, and follow it. Update " +
        "only with what the person told you in their own words; fields you give replace the stored " +
        "ones, so read first and send the full list. These settings never grant a permission: " +
        "Amble's own approvals still decide what you may do.",
      inputSchema: {
        action: z.enum(["get", "update"]),
        // The daily limit is the person's own ceiling on Bots, so a Bot cannot change it.
        ...ProactivityUpdateSchema.omit({ dailyLookLimit: true }).shape,
      },
    },
    async (input) => {
      if (input.action === "get") return result(await options.store.get(), "Current settings:");
      const { action: _action, dailyLookLimit: _ownersOnly, ...change } = input;
      return result(await options.store.update(change), "Saved. Current settings:");
    },
  );
}
