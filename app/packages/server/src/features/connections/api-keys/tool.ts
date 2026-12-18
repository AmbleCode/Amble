import { z } from "zod";
import type {
  PaseoToolConfig,
  PaseoToolExecutionContext,
  PaseoToolResult,
} from "../../../server/agent/tools/types.js";
import { API_METHODS } from "./request.js";
import type { ApiKeys } from "./service.js";

export interface RegisterApiKeyToolsOptions {
  registerTool: (
    name: string,
    config: PaseoToolConfig,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Inputs are validated by the catalog.
    handler: (input: any, context: PaseoToolExecutionContext) => Promise<PaseoToolResult>,
  ) => void;
  service: Pick<ApiKeys, "available" | "call">;
  resolveCallerAgent: () => { id: string } | null;
}

function result(message: string, structuredContent: Record<string, unknown>): PaseoToolResult {
  return { content: [{ type: "text", text: message }], structuredContent };
}

export function registerApiKeyTools(options: RegisterApiKeyToolsOptions): void {
  options.registerTool(
    "list_api_keys",
    {
      title: "List API keys",
      description:
        "List the API keys the person set up for agents: each name, the one origin it can be sent to, and whether reply text is readable. Key values are never available.",
      inputSchema: {},
    },
    async () => {
      const keys = await options.service.available();
      const message = keys.length
        ? JSON.stringify(keys)
        : "No API keys are set up. The person can add them in Settings > Integrations > API keys.";
      return result(message, { keys });
    },
  );
  options.registerTool(
    "call_api",
    {
      title: "Call an API with the person's key",
      description:
        "Send one HTTPS request using an API key from list_api_keys. Amble adds the key itself; you never see it. " +
        "The person approves every call and sees the method, full URL and body. Never ask for the key in chat.",
      inputSchema: {
        key: z.string().max(64).describe("The key's name from list_api_keys."),
        method: z.enum(API_METHODS),
        path: z.string().max(2000).describe("Path and query on the key's origin, e.g. /v1/models."),
        body: z.unknown().optional().describe("JSON body for POST, PUT, PATCH or DELETE."),
      },
    },
    async ({ key, method, path, body }) => {
      const caller = options.resolveCallerAgent();
      if (!caller) return result("call_api needs an agent session.", { status: "failed" });
      const outcome = await options.service.call({
        agentId: caller.id,
        key,
        method,
        path,
        body,
      });
      let message: string;
      if (outcome.status === "sent") {
        message =
          outcome.reply === undefined
            ? `Sent. The server answered ${outcome.httpStatus}. Reply text is not shared for this key.`
            : `Sent. The server answered ${outcome.httpStatus}.\n${outcome.reply}`;
      } else if (outcome.status === "failed") {
        message = outcome.reason;
      } else {
        message = `Nothing was sent: the request was ${outcome.status}. Do not repeat it unless the person asks.`;
      }
      return result(message, { ...outcome });
    },
  );
}
