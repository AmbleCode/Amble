import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { z } from "zod";
import { writePrivateFileAtomicSync } from "../../../server/private-files.js";
import type { A2APeerStatus } from "@getpaseo/protocol/a2a-channel";

/**
 * Owner-created A2A peers (ADR-0136). A peer's token is generated once, returned once and stored as a
 * salted SHA-256 hash. Verification is constant time over every stored hash, so a wrong token takes
 * the same path whether or not a name exists. Usage is persisted per UTC day.
 */
const Peer = z
  .object({
    peerId: z.string().max(160),
    name: z.string().max(64),
    tokenHash: z.string().length(64),
    enabled: z.boolean(),
    projectId: z.string().max(512).nullable(),
    perMinute: z.number().int(),
    perDay: z.number().int(),
    createdAt: z.number(),
    usageDay: z.string().max(10),
    tasksToday: z.number().int().min(0),
    lastTaskAt: z.number().optional(),
  })
  .strict();
type Peer = z.infer<typeof Peer>;
const StoreState = z
  .object({ salt: z.string().length(32), peers: z.array(Peer).max(100) })
  .strict();
const MAX_PEERS = 50;

const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

export function createA2APeerStore(options: { file: string; now?: () => number }) {
  const now = options.now ?? Date.now;
  let store: z.infer<typeof StoreState> = {
    salt: randomBytes(16).toString("hex"),
    peers: [],
  };
  const persist = () => writePrivateFileAtomicSync(options.file, `${JSON.stringify(store)}\n`);
  const hash = (token: string) =>
    createHash("sha256").update(`${store.salt}:${token}`).digest("hex");
  const minuteEvents = new Map<string, number[]>();

  function roll(peer: Peer): Peer {
    const day = dayOf(now());
    if (peer.usageDay === day) return peer;
    return { ...peer, usageDay: day, tasksToday: 0 };
  }

  function publicPeer(peer: Peer): A2APeerStatus {
    const current = roll(peer);
    return {
      peerId: current.peerId,
      name: current.name,
      enabled: current.enabled,
      projectId: current.projectId,
      perMinute: current.perMinute,
      perDay: current.perDay,
      createdAt: new Date(current.createdAt).toISOString(),
      tasksToday: current.tasksToday,
      ...(current.lastTaskAt ? { lastTaskAt: new Date(current.lastTaskAt).toISOString() } : {}),
    };
  }

  return {
    async load(): Promise<void> {
      try {
        if ((await stat(options.file)).size > 1_048_576) return;
        store = StoreState.parse(JSON.parse(await readFile(options.file, "utf8")));
      } catch {
        store = { salt: randomBytes(16).toString("hex"), peers: [] };
      }
    },
    list(): A2APeerStatus[] {
      return store.peers.map(publicPeer);
    },
    count(): number {
      return store.peers.length;
    },
    create(input: {
      name: string;
      projectId: string | null;
      perMinute: number;
      perDay: number;
    }): { peer: A2APeerStatus; token: string } | { error: "duplicate" | "full" } {
      if (store.peers.length >= MAX_PEERS) return { error: "full" };
      if (store.peers.some((peer) => peer.name === input.name)) return { error: "duplicate" };
      const token = randomBytes(32).toString("base64url");
      const at = now();
      const peer: Peer = {
        peerId: `peer_${randomBytes(8).toString("hex")}`,
        name: input.name,
        tokenHash: hash(token),
        enabled: true,
        projectId: input.projectId,
        perMinute: input.perMinute,
        perDay: input.perDay,
        createdAt: at,
        usageDay: dayOf(at),
        tasksToday: 0,
      };
      store.peers = [...store.peers, peer];
      persist();
      return { peer: publicPeer(peer), token };
    },
    remove(peerId: string): boolean {
      if (!store.peers.some((peer) => peer.peerId === peerId)) return false;
      store.peers = store.peers.filter((peer) => peer.peerId !== peerId);
      minuteEvents.delete(peerId);
      persist();
      return true;
    },
    /** Constant time over every stored hash. Unknown tokens compare against a dummy digest. */
    verify(token: string): A2APeerStatus | null {
      if (!token) return null;
      const wanted = Buffer.from(hash(token), "hex");
      let match: Peer | undefined;
      for (const peer of store.peers) {
        const have = Buffer.from(peer.tokenHash, "hex");
        if (have.length === wanted.length && timingSafeEqual(have, wanted)) match = peer;
      }
      if (!match || !match.enabled) return null;
      return publicPeer(match);
    },
    /** `ok`, or the budget that refused the request. A refusal starts no work. */
    charge(peerId: string): { ok: true } | { ok: false; code: "minute" | "day" } {
      const peer = store.peers.find((entry) => entry.peerId === peerId);
      if (!peer) return { ok: false, code: "day" };
      const at = now();
      const current = roll(peer);
      if (current.tasksToday >= current.perDay) return { ok: false, code: "day" };
      const recent = (minuteEvents.get(peerId) ?? []).filter((entry) => entry > at - 60_000);
      if (recent.length >= current.perMinute) return { ok: false, code: "minute" };
      recent.push(at);
      minuteEvents.set(peerId, recent);
      store.peers = store.peers.map((entry) =>
        entry.peerId === peerId
          ? Object.assign({}, current, { tasksToday: current.tasksToday + 1, lastTaskAt: at })
          : entry,
      );
      persist();
      return { ok: true };
    },
  };
}
export type A2APeerStore = ReturnType<typeof createA2APeerStore>;
