/*
 * Adapted from server/store.ts in stv1024/token-ledger (MIT), Copyright (c) 2026 TokenLedger
 * contributors. Modified by Amble Contributors; see THIRD_PARTY_NOTICES.md.
 */
import { appendFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { ReplySchema, type Reply } from "../shared/ledger";

const MAX_REPLIES = 5000;
const TRIM_AT = 5500;
const RECENT = 40;

export interface Summary {
  replies: number;
  priced: number;
  costUsd: number | null;
  recent: Reply[];
}

export interface Store {
  append(reply: Reply): Promise<void>;
  summary(since: string): Promise<Summary>;
}

export function summarize(replies: readonly Reply[], since: string): Summary {
  const from = Date.parse(since);
  let count = 0;
  let priced = 0;
  let cost = 0;
  const recent: Reply[] = [];
  for (let index = replies.length - 1; index >= 0; index--) {
    const reply = replies[index]!;
    if (recent.length < RECENT) recent.push(reply);
    if (!(Date.parse(reply.at) >= from)) continue;
    count += 1;
    if (reply.costUsd === null) continue;
    priced += 1;
    cost += reply.costUsd;
  }
  return {
    replies: count,
    priced,
    costUsd: priced > 0 ? Math.round(cost * 1000) / 1000 : null,
    recent,
  };
}

export function createStore(directory: string): Store {
  const file = path.join(directory, "replies.jsonl");
  let replies: Reply[] = [];
  let loading: Promise<void> | null = null;
  let writes: Promise<void> = Promise.resolve();

  function load(): Promise<void> {
    loading ??= (async () => {
      let text: string;
      try {
        text = await readFile(file, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        throw error;
      }
      for (const line of text.split("\n")) {
        if (!line.trim()) continue;
        try {
          replies.push(ReplySchema.parse(JSON.parse(line)));
        } catch {
          // Skip a corrupt line rather than losing the whole ledger.
        }
      }
    })().catch((error) => {
      loading = null;
      throw error;
    });
    return loading;
  }

  return {
    append(reply) {
      const write = writes.then(async () => {
        await load();
        await mkdir(directory, { recursive: true });
        await appendFile(file, `${JSON.stringify(reply)}\n`, "utf8");
        replies.push(reply);
        if (replies.length <= TRIM_AT) return undefined;
        const retained = replies.slice(-MAX_REPLIES);
        await writeFile(
          `${file}.tmp`,
          `${retained.map((row) => JSON.stringify(row)).join("\n")}\n`,
          "utf8",
        );
        await rename(`${file}.tmp`, file);
        replies = retained;
        return undefined;
      });
      // Keep the queue usable after a failed write; the caller still sees the failure.
      writes = write.catch(() => undefined);
      return write;
    },
    async summary(since) {
      await writes;
      await load();
      return summarize(replies, since);
    },
  };
}
