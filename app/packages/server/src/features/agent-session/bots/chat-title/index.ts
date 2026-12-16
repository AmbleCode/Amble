import type { AgentManager } from "../../../../server/agent/agent-manager.js";
import type { ProviderSnapshotManager } from "../../../../server/agent/provider-snapshot-manager.js";
import type { StructuredGenerationDaemonConfig } from "../../../../server/agent/structured-generation-providers.js";
import { resolveCreateAgentTitles } from "../../../../server/agent/create-agent-title.js";
import {
  generateConversationTitle,
  type GenerateConversationTitleOptions,
} from "../../../../server/conversation-title-generator.js";
import { redactSecrets } from "../../../safety/secret-redaction/index.js";

export interface BotChatTitleAgent {
  title: string | null;
  cwd: string;
  provider: string;
  model: string | null;
  thinkingOptionId: string | null;
}

export interface BotChatTitleLogger {
  info: (obj: object, msg?: string) => void;
  warn: (obj: object, msg?: string) => void;
  error: (obj: object, msg?: string) => void;
}

/** Removes labels, quotes, markdown and ending punctuation; keeps a short single line. */
export function cleanBotChatTitle(raw: string): string {
  let title = raw.replace(/\s+/gu, " ").trim();
  title = title.replace(/^(?:conversation\s+)?title\s*:\s*/iu, "");
  title = title.replace(
    /^["'\u201c\u201d\u2018\u2019`*_#\s]+|["'\u201c\u201d\u2018\u2019`*_#\s]+$/gu,
    "",
  );
  title = title
    .replace(/[*_`~]/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
  title = title.replace(/[.!?;:,]+$/u, "").trim();
  if (title.length > 80) {
    const cut = title.slice(0, 80);
    const boundary = cut.lastIndexOf(" ");
    title = (boundary > 30 ? cut.slice(0, boundary) : cut).trim();
  }
  return title;
}

export interface BotChatTitleDeps {
  agentManager: AgentManager;
  providerSnapshotManager?: Pick<ProviderSnapshotManager, "listProviders">;
  readDaemonConfig?: () => StructuredGenerationDaemonConfig | null;
  readAgent(agentId: string): BotChatTitleAgent | null;
  setAgentTitle(agentId: string, title: string): Promise<void>;
  retitleChat(input: {
    agentId: string;
    previousTitle: string;
    title: string;
  }): Promise<"updated" | "missing" | "user-set">;
  generate?: (options: GenerateConversationTitleOptions) => Promise<string | null>;
  logger: BotChatTitleLogger;
}

/**
 * Schedules one short model title after a Bot chat's first message. The provisional title is the
 * first line the chat started with; if either the agent or Bot chat title changed since then, the
 * person's title wins. Secrets are redacted before the excerpt reaches the title model.
 */
export function createBotChatTitler(deps: BotChatTitleDeps) {
  const generate = deps.generate ?? generateConversationTitle;
  return (agentId: string, firstMessage: string): void => {
    void (async () => {
      const redacted = redactSecrets(firstMessage, { urls: true }).trim();
      if (!redacted) return;
      const agent = deps.readAgent(agentId);
      if (!agent) return;
      const provisionalAgent = resolveCreateAgentTitles({
        initialPrompt: firstMessage,
      }).provisionalTitle;
      const currentAgentTitle = agent.title?.trim() ?? "";
      if (provisionalAgent && currentAgentTitle && currentAgentTitle !== provisionalAgent) return;
      const provisionalChat = firstMessage.trim().slice(0, 160);
      const generated = await generate({
        agentManager: deps.agentManager,
        cwd: agent.cwd,
        providerSnapshotManager: deps.providerSnapshotManager,
        daemonConfig: deps.readDaemonConfig?.() ?? null,
        currentSelection: {
          provider: agent.provider,
          model: agent.model,
          thinkingOptionId: agent.thinkingOptionId,
        },
        firstAgentContext: { prompt: redacted },
        logger: deps.logger,
      });
      const title = cleanBotChatTitle(generated ?? "");
      if (!title) return;
      const current = deps.readAgent(agentId);
      if (!current) return;
      const currentTitle = current.title?.trim() ?? "";
      if (provisionalAgent && currentTitle && currentTitle !== provisionalAgent) return;
      const chatResult = await deps.retitleChat({
        agentId,
        previousTitle: provisionalChat,
        title,
      });
      if (chatResult === "user-set") return;
      await deps.setAgentTitle(agentId, title);
    })().catch((error) => {
      deps.logger.warn({ err: error, agentId }, "Bot chat title generation failed");
    });
  };
}
