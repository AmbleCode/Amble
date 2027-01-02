import { readFile } from "node:fs/promises";
import path from "node:path";
import { BotLookRecordSchema, type BotLookRecord } from "@getpaseo/protocol/bot-proactivity";
import { z } from "zod";
import { writePrivateFileAtomic } from "../../../../server/private-files.js";
import type { AgentTimelineItem } from "../../../../server/agent/agent-sdk-types.js";

const MAX_RECORDS = 300;
const Saved = z.array(BotLookRecordSchema);

export interface LookLog {
  started(look: Pick<BotLookRecord, "id" | "agentId" | "at" | "when">): Promise<void>;
  /** Closes the running look of this conversation, if it has one. */
  finished(agentId: string, end: { failed: boolean; costUsd: number | null }): Promise<void>;
  failed(id: string): Promise<void>;
  /** Newest first. */
  list(agentIds: readonly string[], limit?: number): Promise<BotLookRecord[]>;
}

/** What a look used and said: everything in the conversation after its prompt. */
export function lookFromTimeline(
  items: readonly AgentTimelineItem[],
  id: string,
): { read: string[]; said: string | null } {
  const start = items.findIndex(
    (item) => item.type === "user_message" && item.clientMessageId === id,
  );
  if (start < 0) return { read: [], said: null };
  const after = items.slice(start + 1);
  const read = after.flatMap((item) =>
    item.type === "tool_call" ? [item.name.slice(0, 120)] : [],
  );
  const said = after
    .flatMap((item) => {
      if (item.type === "assistant_message") return [item.text];
      // A held reply was still something the Bot raised.
      return item.type === "notification" && item.message.startsWith("Held message.")
        ? [item.message]
        : [];
    })
    .join("")
    .trim();
  return { read: [...new Set(read)].slice(0, 20), said: said ? said.slice(0, 400) : null };
}

export function createLookLog(
  directory: string,
  readItems: (agentId: string) => Promise<readonly AgentTimelineItem[]>,
): LookLog {
  const file = path.join(directory, "look-log.json");
  let loaded: Promise<BotLookRecord[]> | null = null;
  let tail: Promise<unknown> = Promise.resolve();

  async function read(): Promise<BotLookRecord[]> {
    try {
      const saved = Saved.parse(JSON.parse(await readFile(file, "utf8")));
      // A look still running in the file was cut off when the host stopped.
      for (const row of saved) if (row.outcome === "running") row.outcome = "failed";
      return saved;
    } catch {
      return [];
    }
  }
  const rows = () => (loaded ??= read());

  function change(apply: (current: BotLookRecord[]) => Promise<BotLookRecord[]>): Promise<void> {
    const next = tail.then(async () => {
      const updated = (await apply(await rows())).slice(-MAX_RECORDS);
      loaded = Promise.resolve(updated);
      await writePrivateFileAtomic(file, JSON.stringify(updated), { ownerOnlyAcl: true });
      return undefined;
    });
    tail = next.catch(() => undefined);
    return next;
  }

  return {
    started: (look) =>
      change(async (current) => [
        ...current,
        { ...look, outcome: "running", read: [], said: null, costUsd: null },
      ]),
    finished: (agentId, end) =>
      change(async (current) => {
        const open = current.findLast(
          (row) => row.agentId === agentId && row.outcome === "running",
        );
        if (!open) return current;
        const found = lookFromTimeline(await readItems(agentId), open.id);
        const quietOrRaised = found.said ? "raised" : "quiet";
        const closed: BotLookRecord = {
          ...open,
          ...found,
          outcome: end.failed ? "failed" : quietOrRaised,
          costUsd: end.costUsd,
        };
        return current.map((row) => (row === open ? closed : row));
      }),
    failed: (id) =>
      change(async (current) =>
        current.map((row) => (row.id === id ? { ...row, outcome: "failed" } : row)),
      ),
    async list(agentIds, limit = 20) {
      await tail;
      const wanted = new Set(agentIds);
      return (await rows())
        .filter((row) => wanted.has(row.agentId))
        .slice(-limit)
        .toReversed();
    },
  };
}
