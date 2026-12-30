import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type {
  TranscriptSearchPayload,
  TranscriptSearchRequest,
  TranscriptSearchResult,
} from "@getpaseo/protocol/transcript-search";

export type TranscriptQuery = Omit<TranscriptSearchRequest, "type" | "requestId">;
export type TranscriptSearchClient = Pick<DaemonClient, "searchTranscripts">;

export interface TranscriptHost {
  serverId: string;
  name: string;
  /** Null while the computer is not connected. */
  client: TranscriptSearchClient | null;
  supported: boolean;
}

export type HostCoverage =
  | { serverId: string; name: string; state: "offline" | "outdated" | "failed" }
  | {
      serverId: string;
      name: string;
      state: "searched";
      coverage: TranscriptSearchPayload["coverage"];
    };

export interface FoundChat extends TranscriptSearchResult {
  serverId: string;
  hostName: string;
  /** Its place in the answering computer's own order. */
  rank: number;
}

export interface TranscriptAnswer {
  chats: FoundChat[];
  hosts: HostCoverage[];
  projects: { serverId: string; projectId: string; name: string }[];
  providers: string[];
  patternError: "invalid_pattern" | "pattern_too_slow" | null;
}

/** Asks every chosen computer and keeps what each one could and could not cover. */
export async function searchHosts(
  hosts: readonly TranscriptHost[],
  query: TranscriptQuery,
): Promise<TranscriptAnswer> {
  const answers = await Promise.all(
    hosts.map(async (host) => {
      const base = { serverId: host.serverId, name: host.name };
      if (!host.client) return { host, coverage: { ...base, state: "offline" as const } };
      if (!host.supported) return { host, coverage: { ...base, state: "outdated" as const } };
      try {
        const payload = await host.client.searchTranscripts(query);
        if (payload.error === "unavailable")
          return { host, coverage: { ...base, state: "failed" as const } };
        return {
          host,
          payload,
          coverage: { ...base, state: "searched" as const, coverage: payload.coverage },
        };
      } catch {
        return { host, coverage: { ...base, state: "failed" as const } };
      }
    }),
  );
  const chats: FoundChat[] = [];
  const projects: TranscriptAnswer["projects"] = [];
  const providers = new Set<string>();
  let patternError: TranscriptAnswer["patternError"] = null;
  for (const { host, payload } of answers) {
    if (!payload) continue;
    if (payload.error && payload.error !== "unavailable") patternError = payload.error;
    payload.results.forEach((result, rank) =>
      chats.push({ ...result, serverId: host.serverId, hostName: host.name, rank }),
    );
    for (const project of payload.projects) projects.push({ serverId: host.serverId, ...project });
    for (const provider of payload.providers) providers.add(provider);
  }
  return {
    chats: mergeChats(chats, query.sort ?? "relevance"),
    hosts: answers.map((answer) => answer.coverage),
    projects,
    providers: [...providers].sort(),
    patternError,
  };
}

/** Relevance scores are not comparable between computers, so their rankings take turns. */
export function mergeChats(chats: FoundChat[], sort: "relevance" | "recent"): FoundChat[] {
  const latest = (chat: FoundChat) =>
    chat.matches.reduce((time, match) => (match.timestamp > time ? match.timestamp : time), "");
  return [...chats].sort(
    (a, b) => (sort === "relevance" ? a.rank - b.rank : 0) || latest(b).localeCompare(latest(a)),
  );
}

export function sinceDaysAgo(days: number | null, now: number): string | undefined {
  return days === null ? undefined : new Date(now - days * 86_400_000).toISOString();
}

/** A quoted excerpt that says which chat, computer, date and message it came from. */
export function citeExcerpt(heading: string, snippet: string): string {
  return `> ${heading}\n> ${snippet}\n`;
}

/** Splits a snippet into plain and highlighted runs. */
export function highlightRuns(snippet: string, highlights: readonly (readonly [number, number])[]) {
  const runs: { text: string; marked: boolean; key: number }[] = [];
  let at = 0;
  for (const [from, to] of [...highlights].sort((a, b) => a[0] - b[0])) {
    if (from < at || to > snippet.length || to <= from) continue;
    if (from > at) runs.push({ text: snippet.slice(at, from), marked: false, key: at });
    runs.push({ text: snippet.slice(from, to), marked: true, key: from });
    at = to;
  }
  if (at < snippet.length) runs.push({ text: snippet.slice(at), marked: false, key: at });
  return runs;
}
