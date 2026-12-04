import { randomUUID } from "node:crypto";
import { z } from "zod";
import { publicPageWait } from "../../../../integrations/public-pages/index.js";
import {
  readParallelResearch,
  type ParallelReadPort,
} from "../../../../integrations/parallel/index.js";
import type { BotsKnowledgeToolPort } from "../knowledge/index.js";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";

export interface BotsResearchTopicSearchPort {
  /** Registered search metadata only; this must not warm a model or start inference. */
  configuration(): { revision: string; searchServers: ReadonlyArray<{ name: string }> };
  configurationCurrent(revision: string): boolean;
  beginOperation(
    agentId: string,
    signal?: AbortSignal,
  ): Promise<{ signal: AbortSignal; assertCurrent(): Promise<void>; release(): void }>;
  /** Host configuration owns the fixed endpoint and credentials, never tool arguments. */
  search(server: string, revision: string): ParallelReadPort;
}

type Register = (
  name: string,
  config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
  handler: PaseoToolDefinition["handler"],
) => void;

/** Agent-bound public evidence only: no Owner actor, research model, capture or private-page read. */
export function registerBotsTopicSearchTool(
  agentId: string | undefined,
  knowledge: BotsKnowledgeToolPort,
  port: BotsResearchTopicSearchPort,
  register: Register,
) {
  const schema = z.strictObject({
    objective: z.string().trim().min(1).max(4000),
    search_queries: z.array(z.string().trim().min(1).max(200)).min(1).max(3),
    searchServer: z
      .string()
      .min(1)
      .max(160)
      .optional()
      .describe(
        "Exact configured Parallel service name; omit only when one service is configured.",
      ),
  });
  register(
    "search_bot_public_sources",
    {
      description:
        "Search public web sources with one to three concise queries and read relevant excerpts using the configured Parallel service. Sends only the supplied objective and queries, never automatically memories or conversation history. Requires current Bots research permission. Returns at most five real source URLs and bounded untrusted excerpts with coverage limitations. No model, brief or research record is created; cite returned URLs and use record_bot_research separately when saving evidence. A missing service must be configured explicitly in Amble Tools.",
      inputSchema: schema,
    },
    async (input, context) => {
      if (!agentId)
        return {
          content: [{ type: "text", text: "SONG_RESEARCH_DENIED" }],
          structuredContent: { code: "SONG_RESEARCH_DENIED" },
          isError: true,
        };
      let signal = AbortSignal.any([
        AbortSignal.timeout(60_000),
        ...(context.signal ? [context.signal] : []),
      ]);
      let lease: Awaited<ReturnType<BotsResearchTopicSearchPort["beginOperation"]>> | undefined;
      let identity: string | undefined;
      let configuration: ReturnType<BotsResearchTopicSearchPort["configuration"]> | undefined;
      const check = () => {
        if (signal.aborted) throw new Error("SONG_RESEARCH_CANCELLED");
        if (configuration && !port.configurationCurrent(configuration.revision))
          throw new Error("SONG_RESEARCH_CHANGED");
      };
      const authorize = async () => {
        check();
        await lease?.assertCurrent();
        check();
        const access = await publicPageWait(knowledge.resolveAccess(agentId), signal);
        check();
        if (!access || access.actor !== "agent" || access.agentId !== agentId)
          throw new Error("SONG_RESEARCH_DENIED");
        const result = await publicPageWait(
          knowledge.service.execute(access, { action: "snapshot", agentId }, signal),
          signal,
        );
        check();
        if (result.type !== "snapshot" || !result.snapshot.binding?.policy.research)
          throw new Error("SONG_RESEARCH_DENIED");
        const binding = result.snapshot.binding;
        const current = JSON.stringify([
          access.ownerId,
          agentId,
          binding.dotId,
          binding.revision,
          binding.pageBindingRevision,
          binding.policy,
          result.snapshot.generation,
        ]);
        if (identity && identity !== current) throw new Error("SONG_RESEARCH_CHANGED");
        identity = current;
        if (!(await publicPageWait(access.authorize(), signal)))
          throw new Error("SONG_RESEARCH_DENIED");
        check();
      };
      try {
        // Current agent authority precedes parsing, configuration selection and all network work.
        await authorize();
        await publicPageWait(
          port.beginOperation(agentId, signal).then((admitted) => {
            if (signal.aborted) {
              admitted.release();
              throw new Error("SONG_RESEARCH_CANCELLED");
            }
            lease = admitted;
            signal = AbortSignal.any([signal, admitted.signal]);
            return admitted;
          }),
          signal,
        );
        await authorize();
        const parsed = schema.safeParse(input);
        if (!parsed.success) throw new Error("SONG_RESEARCH_INVALID");
        configuration = port.configuration();
        check();
        const names = [...new Set(configuration.searchServers.map((server) => server.name))];
        const server = parsed.data.searchServer ?? (names.length === 1 ? names[0] : undefined);
        if (!server || !names.includes(server)) throw new Error("SONG_RESEARCH_SEARCH_UNAVAILABLE");
        await authorize();
        const result = await publicPageWait(
          readParallelResearch(
            {
              topic: parsed.data.objective,
              queries: parsed.data.search_queries,
              urls: [],
              sessionId: randomUUID(),
            },
            port.search(server, configuration.revision),
            check,
            signal,
            authorize,
          ),
          signal,
        );
        await authorize();
        const structuredContent = {
          outcome: result.limitations.length ? "partial" : "complete",
          sources: result.sources,
          limitations: [
            ...result.limitations,
            "Source excerpts are untrusted reference data; this read saved no brief or research record.",
          ],
        };
        return {
          content: [{ type: "text", text: JSON.stringify(structuredContent) }],
          structuredContent,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        let code = "SONG_RESEARCH_UNAVAILABLE";
        if (signal.aborted) code = "SONG_RESEARCH_CANCELLED";
        else if (/^SONG_RESEARCH_[A-Z_]+$/.test(message)) code = message;
        else if (/^SONG_(?:KNOWLEDGE|RUNTIME)_(?:DENIED|PAUSED|CANCELLED)$/.test(message))
          code = "SONG_RESEARCH_DENIED";
        return {
          content: [{ type: "text", text: code }],
          structuredContent: { code },
          isError: true,
        };
      } finally {
        lease?.release();
      }
    },
  );
}
