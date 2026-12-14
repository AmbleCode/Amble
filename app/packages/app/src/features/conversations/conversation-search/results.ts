import type { FetchAgentHistoryEntry } from "@getpaseo/client/internal/daemon-client";
import type { AggregatedAgent } from "@/hooks/use-aggregated-agents";

export type HistoryContentMatch = NonNullable<FetchAgentHistoryEntry["contentMatch"]>;

/** A History row, with the saved message it matched while a search is on. */
export type HistoryAgent = AggregatedAgent & { contentMatch?: HistoryContentMatch };

export interface HistorySearchCoverage {
  serverId: string;
  serverName: string;
  /** "unavailable" is also a host too old to say: it searches names, titles and branches. */
  status: "partial" | "unavailable";
  truncated: boolean;
}
