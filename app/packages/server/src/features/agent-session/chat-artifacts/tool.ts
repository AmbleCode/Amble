import { z } from "zod";
import type { PaseoToolConfig, PaseoToolResult } from "../../../server/agent/tools/types.js";
import type { ChatArtifactsService } from "./service.js";

export const LIST_CHAT_ARTIFACTS_TOOL = "list_chat_artifacts";
const PAGE = 50;

const INPUT = z.object({
  offset: z.number().int().min(0).optional().describe("Skip this many of the newest entries."),
});

export interface ChatArtifactsToolBinding {
  name: typeof LIST_CHAT_ARTIFACTS_TOOL;
  config: PaseoToolConfig;
  handler: (input: unknown) => Promise<PaseoToolResult>;
}

/** The agent reading its own conversation's list: names and paths, never contents. */
export function createChatArtifactsToolBinding(params: {
  service: Pick<ChatArtifactsService, "list">;
  callerAgentId: string;
}): ChatArtifactsToolBinding {
  return {
    name: LIST_CHAT_ARTIFACTS_TOOL,
    config: {
      title: "List this chat's artifacts",
      description:
        "Lists the files this conversation has created or been given, newest first, from the host's saved record. It stays complete after context compaction or a provider switch. Returns names and paths, not contents.",
      inputSchema: INPUT,
    },
    handler: async (input: unknown) => {
      const offset = INPUT.safeParse(input).data?.offset ?? 0;
      const { artifacts } = await params.service.list(params.callerAgentId);
      const page = artifacts
        .toReversed()
        .slice(offset, offset + PAGE)
        .map((artifact) => ({
          name: artifact.label,
          kind: artifact.source === "agent" ? artifact.tier : "shared",
          path: artifact.copyPath ?? artifact.path,
          availability: artifact.availability,
        }));
      const result = { total: artifacts.length, offset, artifacts: page };
      return {
        content: [{ type: "text", text: JSON.stringify(result) }],
        structuredContent: result,
      };
    },
  };
}
