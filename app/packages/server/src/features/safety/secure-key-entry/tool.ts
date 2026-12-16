import { z } from "zod";
import { getParentAgentIdFromLabels } from "@getpaseo/protocol/agent-labels";
import type {
  PaseoToolConfig,
  PaseoToolExecutionContext,
  PaseoToolResult,
} from "../../../server/agent/tools/types.js";
import type { SecureKeyEntry, SecureKeyFailure, SecureKeyResult } from "./service.js";

export interface RegisterSecureKeyToolOptions {
  registerTool: (
    name: string,
    config: PaseoToolConfig,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Inputs are validated by the catalog.
    handler: (input: any, context: PaseoToolExecutionContext) => Promise<PaseoToolResult>,
  ) => void;
  service: Pick<SecureKeyEntry, "request" | "startedByLimitedDevice">;
  agents: {
    getAgent(agentId: string): { labels: Record<string, string> } | null;
    isGuestTurn(agentId: string): boolean;
  };
  resolveCallerAgent: () => { id: string; cwd: string } | null;
}

const FAILURES: Record<SecureKeyFailure, string> = {
  invalid_names: "Give 1 to 20 distinct environment variable names (letters, digits, underscores).",
  already_waiting: "A key request is already waiting in this chat. Wait for its answer.",
  device_not_allowed:
    "This chat is being driven by someone who can't add keys on this computer. Tell them it needs a device with file or terminal access.",
  no_chat: "Amble could not show the request in this chat.",
  not_a_dotenv_file: "The path must be a dotenv file, such as .env or .env.local.",
  outside_workspace: "The path must be inside this chat's folder.",
  symlink: "The path goes through a symbolic link. Use the file's real location in this folder.",
  folder_missing: "That folder does not exist. Create it first.",
  not_a_file: "That path is not a regular file.",
  protected: "Keys can't be written there.",
  file_too_large: "That file is too large to update.",
  not_text: "That file is not UTF-8 text.",
  changed: "The file changed while the keys were being saved. Nothing was written; ask again.",
  write_failed: "The keys could not be saved.",
  duplicate_names:
    "The file sets one of these names more than once. Fix that without printing values, then ask again.",
  multiline_values: "The file has multi-line quoted values, so Amble will not edit it.",
  unsupported_value: "One of the values can't be written safely on a single dotenv line.",
};

function describe(result: SecureKeyResult): string {
  switch (result.status) {
    case "saved":
      return `Saved ${result.names.join(", ")} to ${result.path}. You are not given the values; do not read or print them.`;
    case "dismissed":
      return "The person dismissed the request. Do not ask again unless they ask you to.";
    case "expired":
      return "The request timed out with no answer.";
    case "cancelled":
      return "The request was cancelled.";
    case "failed":
      return FAILURES[result.reason];
  }
}

function reply(result: SecureKeyResult): PaseoToolResult {
  return {
    content: [{ type: "text", text: describe(result) }],
    structuredContent: { ok: result.status === "saved", ...result },
  };
}

/** The chat itself, or any chat it was started from, was last driven by a limited device. */
function drivenByLimitedDevice(options: RegisterSecureKeyToolOptions, agentId: string): boolean {
  const seen = new Set<string>();
  for (let id: string | null = agentId; id && !seen.has(id); ) {
    seen.add(id);
    if (options.service.startedByLimitedDevice(id) || options.agents.isGuestTurn(id)) return true;
    const labels: Record<string, string> | undefined = options.agents.getAgent(id)?.labels;
    id = labels ? getParentAgentIdFromLabels(labels) : null;
  }
  return false;
}

/** Offered to an agent's own tool session, never to voice or to a session with no caller. */
export function registerSecureKeyToolInScope(
  scope: {
    secureKeys?: RegisterSecureKeyToolOptions["service"] | null;
    callerAgentId?: string;
    voiceOnly?: boolean;
  },
  options: Omit<RegisterSecureKeyToolOptions, "service">,
): void {
  if (!scope.secureKeys || !scope.callerAgentId || scope.voiceOnly) return;
  registerSecureKeyTool({ ...options, service: scope.secureKeys });
}

export function registerSecureKeyTool(options: RegisterSecureKeyToolOptions): void {
  options.registerTool(
    "request_keys",
    {
      title: "Ask the person for keys",
      description:
        "Ask the person for API keys, tokens or other secret environment values. They type them into a private card in this chat and Amble writes them to a dotenv file in this chat's folder, keeping its other lines. " +
        "You get back the names and the path, never the values. Ask for every name you need in one call. " +
        "Never ask someone to paste a secret into chat, and never read or print the file afterwards to check it.",
      inputSchema: {
        names: z
          .array(z.string())
          .min(1)
          .max(20)
          .describe("Environment variable names, e.g. ['OPENAI_API_KEY']."),
        path: z
          .string()
          .max(1024)
          .optional()
          .describe("Dotenv file inside this chat's folder. Default: .env"),
        purpose: z
          .string()
          .max(300)
          .optional()
          .describe("Short, plain reason shown to the person."),
        descriptions: z
          .record(z.string(), z.string().max(200))
          .optional()
          .describe("Optional short hint per name, shown under its field."),
      },
    },
    async ({ names, path, purpose, descriptions }, context) => {
      const caller = options.resolveCallerAgent();
      if (!caller) return reply({ status: "failed", reason: "no_chat" });
      if (drivenByLimitedDevice(options, caller.id))
        return reply({ status: "failed", reason: "device_not_allowed" });
      return reply(
        await options.service.request({
          agentId: caller.id,
          cwd: caller.cwd,
          path: path ?? ".env",
          names,
          ...(purpose ? { purpose } : {}),
          ...(descriptions ? { descriptions } : {}),
          ...(context.signal ? { signal: context.signal } : {}),
        }),
      );
    },
  );
}
