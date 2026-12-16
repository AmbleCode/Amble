// Adapted from paseo-exporter (MIT), github.com/sgoley/paseo-exporter,
// server/history.ts at 056d4252. Copyright (c) 2026 Scott Goley
// Changes for Amble: reads through the app's host client instead of a plugin server handle.
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";

export type ChatExportClient = Pick<DaemonClient, "fetchAgentTimeline">;
type HistoryPage = Awaited<ReturnType<ChatExportClient["fetchAgentTimeline"]>>;
export type ChatExportEntry = Pick<
  HistoryPage["entries"][number],
  "item" | "seqStart" | "seqEnd" | "timestamp"
>;

/** Freezes the newest boundary, then walks backwards so a running chat cannot grow forever. */
export async function fetchChatHistory(client: ChatExportClient, agentId: string) {
  const pages: ChatExportEntry[][] = [];
  let cursor: HistoryPage["startCursor"] = null;
  let epoch: string | undefined;
  let agent: HistoryPage["agent"] = null;
  const seen = new Set<string>();
  for (;;) {
    const page = await client.fetchAgentTimeline(agentId, {
      direction: cursor ? "before" : "tail",
      ...(cursor ? { cursor } : {}),
      limit: 200,
      projection: "projected",
    });
    if (page.error) throw new Error(page.error);
    if (
      page.staleCursor ||
      page.gap ||
      (epoch !== undefined && (page.epoch !== epoch || page.reset))
    )
      throw new Error("CHAT_EXPORT_HISTORY_CHANGED");
    epoch = page.epoch;
    agent ??= page.agent;
    pages.unshift(page.entries);
    if (!page.hasOlder) break;
    const next = page.startCursor;
    const key = next && `${next.epoch}:${next.seq}`;
    if (!next || !key || seen.has(key) || (cursor && next.seq >= cursor.seq))
      throw new Error("CHAT_EXPORT_HISTORY_STALLED");
    seen.add(key);
    cursor = next;
  }
  if (!agent) throw new Error("CHAT_EXPORT_NOT_FOUND");
  // Some hosts include their boundary entry on both pages.
  const unique = new Map<string, ChatExportEntry>();
  for (const entry of pages.flat()) unique.set(`${entry.seqStart}:${entry.seqEnd}`, entry);
  return { agent, entries: [...unique.values()].sort((a, b) => a.seqStart - b.seqStart) };
}
