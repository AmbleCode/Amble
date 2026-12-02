import {
  SongResearchRequestSchema,
  type SongResearchRequest,
  type SongResearchStatus,
} from "@getpaseo/protocol/song-research";

export function prepareBotsResearchRun(input: {
  status: SongResearchStatus;
  runId: string;
  provider: string;
  model: string;
  searchServer: string;
  topic: string;
  queries: string;
  urls: string;
  includeMemories: boolean;
}): Extract<SongResearchRequest, { action: "run" }> {
  const parsed = SongResearchRequestSchema.safeParse({
    ...input.status.target,
    action: "run",
    runId: input.runId,
    stamp: input.status.stamp,
    provider: input.provider,
    model: input.model,
    searchServer: input.searchServer,
    input: {
      topic: input.topic,
      queries: input.queries
        .split(/\r?\n/)
        .map((row) => row.trim())
        .filter(Boolean),
      urls: input.urls
        .split(/\r?\n/)
        .map((row) => row.trim())
        .filter(Boolean),
      includeMemories: input.includeMemories,
    },
  });
  if (
    !parsed.success ||
    parsed.data.action !== "run" ||
    !input.status.researchAllowed ||
    (input.includeMemories && !input.status.memoryAllowed) ||
    !input.status.models.some(
      (row) => row.provider === input.provider && row.model === input.model,
    ) ||
    !input.status.searchServers.some((row) => row.name === input.searchServer)
  )
    throw new Error("SONG_RESEARCH_INVALID");
  return parsed.data;
}
