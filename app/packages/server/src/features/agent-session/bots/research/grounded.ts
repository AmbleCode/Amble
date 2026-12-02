import { z } from "zod";
import {
  createPublicPageReader,
  publicPageWait,
  type PublicPageSource,
} from "../../../../integrations/public-pages/index.js";

const inputSchema = z.strictObject({
  topic: z.string().trim().min(1).max(4000),
  queries: z.array(z.string().trim().min(1).max(1000)).min(1).max(3),
  urls: z.array(z.string().min(1).max(4096)).max(5).default([]),
  includeMemories: z.boolean().default(false),
});
const evidenceSchema = z.strictObject({
  brief: z.string().trim().min(1).max(24000),
  citations: z.array(z.number().int().min(1).max(5)).min(1).max(5),
  limitations: z.array(z.string().max(1000)).max(12),
});
export interface BotsGroundedResearchPorts {
  /** Current host-approved research binding; must fence identity across the whole operation. */
  authorize(): Promise<boolean>;
  signal: AbortSignal;
  readPage?: ReturnType<typeof createPublicPageReader>;
  /** Configured existing search owner. Candidate links still pass the public-page boundary. */
  search?(
    queries: string[],
    options: { signal: AbortSignal; authorize(): Promise<boolean> },
  ): Promise<Array<{ url: string }>>;
  /** Current explicit memory policy and enabled records only; omission means no memory access. */
  readMemories?(): Promise<string>;
  /** Existing canonical Amble model execution owner; never construct a runtime/provider in this adapter. */
  ground?(
    input: { topic: string; sources: PublicPageSource[]; memories: string | null },
    options: { signal: AbortSignal; authorize(): Promise<boolean> },
  ): Promise<unknown>;
}
export class BotsResearchError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "SongResearchError";
  }
}
/** Bounded one-shot research composition. No listener, scheduler, provider SDK, credentials or orchestration state. */
export async function runBotsGroundedResearch(raw: unknown, ports: BotsGroundedResearchPorts) {
  const check = async () => {
    if (ports.signal.aborted) throw new BotsResearchError("SONG_RESEARCH_CANCELLED");
    if (!(await publicPageWait(ports.authorize(), ports.signal)))
      throw new BotsResearchError("SONG_RESEARCH_DENIED");
  };
  await check();
  const parsed = inputSchema.safeParse(raw);
  if (!parsed.success) throw new BotsResearchError("SONG_RESEARCH_INVALID");
  const input = parsed.data;
  let links = input.urls.map((url) => ({ url }));
  const limitations: string[] = [];
  if (ports.search) {
    links = [
      ...links,
      ...(await publicPageWait(
        ports.search(input.queries, { signal: ports.signal, authorize: ports.authorize }),
        ports.signal,
      )),
    ];
    await check();
  } else if (!links.length) throw new BotsResearchError("SONG_RESEARCH_SEARCH_UNAVAILABLE");
  else
    limitations.push(
      "A dedicated topic-search source is not configured; only the supplied public URLs were read.",
    );
  const reader = ports.readPage ?? createPublicPageReader();
  const sources: PublicPageSource[] = [];
  const failures: Array<{ sourceIndex: number; code: string }> = [];
  const seen = new Set<string>();
  for (const link of links.slice(0, 40)) {
    await check();
    if (sources.length === 5) break;
    try {
      const url = new URL(link.url);
      url.hash = "";
      if (seen.has(url.href)) continue;
      seen.add(url.href);
      const source = await publicPageWait(
        reader(url.href, { signal: ports.signal, authorize: ports.authorize }),
        ports.signal,
      );
      await check();
      if (!sources.some((row) => row.url === source.url)) sources.push(source);
    } catch (error) {
      await check();
      failures.push({
        sourceIndex: failures.length + sources.length,
        code: error instanceof BotsResearchError ? error.code : "SONG_RESEARCH_SOURCE_FAILED",
      });
    }
  }
  await check();
  if (!sources.length)
    return {
      outcome: "failed" as const,
      brief: null,
      sources,
      failures,
      limitations,
      citations: [],
    };
  let memories: string | null = null;
  if (input.includeMemories) {
    if (!ports.readMemories) throw new BotsResearchError("SONG_RESEARCH_MEMORY_DENIED");
    memories = await publicPageWait(ports.readMemories(), ports.signal);
    await check();
  }
  if (!ports.ground) throw new BotsResearchError("SONG_RESEARCH_MODEL_UNAVAILABLE");
  // Current permission is checked immediately before the canonical model owner is invoked.
  await check();
  const output = await publicPageWait(
    ports.ground(
      { topic: input.topic, sources, memories },
      { signal: ports.signal, authorize: ports.authorize },
    ),
    ports.signal,
  );
  await check();
  const grounded = evidenceSchema.safeParse(output);
  if (!grounded.success || grounded.data.citations.some((index) => index > sources.length))
    throw new BotsResearchError("SONG_RESEARCH_GROUNDING_INVALID");
  return {
    outcome: failures.length ? ("partial" as const) : ("complete" as const),
    ...grounded.data,
    sources,
    failures,
    limitations: [...limitations, ...grounded.data.limitations].slice(0, 12),
  };
}
