import { z } from "zod";

const urlSchema = z
  .string()
  .url()
  .max(4096)
  .refine((value) => {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    return (
      ["https:", "http:"].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !hostname.includes(":") &&
      !/^\d+(?:\.\d+){0,3}$/.test(hostname) &&
      hostname.includes(".") &&
      !["localhost", "local", "internal", "test", "invalid"].some(
        (suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`),
      )
    );
  });
const sourceSchema = z.object({
  url: urlSchema,
  title: z.string().max(2000).nullable().optional(),
  excerpts: z.array(z.string().max(100000)).max(40).optional(),
  full_content: z.string().max(100000).optional(),
});
const resultSchema = z.object({
  results: z.array(z.unknown()).max(100),
  warnings: z.array(z.unknown()).max(100).nullable().optional(),
  errors: z.array(z.unknown()).max(100).optional(),
});
export interface ParallelSource {
  url: string;
  title: string;
  text: string;
}
export interface ParallelReadPort {
  call(
    tool: "web_search" | "web_fetch",
    args: Record<string, unknown>,
    check: () => void,
    signal: AbortSignal,
    authorize?: () => Promise<void>,
  ): Promise<unknown>;
}
function parseSources(raw: unknown) {
  const parsed = resultSchema.safeParse(raw);
  if (!parsed.success) throw new Error("SONG_RESEARCH_SOURCE_FAILED");
  const sources: ParallelSource[] = [];
  let partial = !!parsed.data.errors?.length || !!parsed.data.warnings?.length;
  for (const candidate of parsed.data.results) {
    const result = sourceSchema.safeParse(candidate);
    if (!result.success) {
      partial = true;
      continue;
    }
    const row = result.data;
    const url = new URL(row.url);
    url.hash = "";
    const text = (row.excerpts?.join("\n\n") || row.full_content || "").trim().slice(0, 6000);
    if (!text) {
      partial = true;
      continue;
    }
    if (sources.some((source) => source.url === url.href)) continue;
    sources.push({ url: url.href, title: (row.title?.trim() || url.hostname).slice(0, 160), text });
    if (sources.length === 5) break;
  }
  return { sources, partial };
}
/** Objective/queries/public URLs only. Never receives memories, credentials or a transcript. */
export async function readParallelResearch(
  input: {
    topic: string;
    queries: string[];
    urls: string[];
    sessionId: string;
  },
  port: ParallelReadPort,
  check: () => void,
  signal: AbortSignal,
  authorize?: () => Promise<void>,
) {
  check();
  if (
    !input.queries.length ||
    input.queries.length > 3 ||
    input.queries.some((query) => !query.trim() || query.length > 200) ||
    input.urls.length > 5 ||
    input.urls.some((url) => !urlSchema.safeParse(url).success)
  )
    throw new Error("SONG_RESEARCH_INVALID");
  if (authorize) await authorize();
  check();
  const common = { search_queries: input.queries, session_id: input.sessionId };
  const searched = parseSources(
    await port.call(
      "web_search",
      { ...common, objective: input.topic.slice(0, 4000) },
      check,
      signal,
      authorize,
    ),
  );
  check();
  if (authorize) await authorize();
  check();
  const urls = [...new Set([...input.urls, ...searched.sources.map((source) => source.url)])].slice(
    0,
    5,
  );
  const limitations: string[] = [];
  let sources = searched.sources;
  if (searched.partial) limitations.push("The search service reported incomplete results.");
  if (urls.length) {
    try {
      const extracted = parseSources(
        await port.call(
          "web_fetch",
          { ...common, urls, objective: input.topic.slice(0, 200) },
          check,
          signal,
          authorize,
        ),
      );
      check();
      if (authorize) await authorize();
      check();
      sources = [
        ...extracted.sources,
        ...sources.filter((source) => !extracted.sources.some((row) => row.url === source.url)),
      ].slice(0, 5);
      if (extracted.partial || extracted.sources.length < urls.length)
        limitations.push("Some source pages could not be extracted.");
    } catch {
      check();
      limitations.push("Source extraction was unavailable; the brief uses search excerpts only.");
    }
  }
  check();
  if (!sources.length) throw new Error("SONG_RESEARCH_NO_SOURCES");
  return { sources, limitations };
}
