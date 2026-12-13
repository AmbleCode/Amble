// Shares the computer makes for one teammate (ADR-0420). They live only in memory: they end with
// the teammate's connection, so none survives a restart, and the saved file keeps its shape.
import type { ShareRecord, ShareStore } from "./store.js";

export interface MemberShareStore extends ShareStore {
  /** `alive` is the person's access, asked again before anything is read or sent. */
  addMember(record: ShareRecord, memberName: string, alive?: () => boolean): void;
  /** False once that access has ended; true for a link anyone can use. */
  memberAlive(shareId: string): boolean;
  /** The teammate's name, or undefined for a link anyone can use. */
  memberName(shareId: string): string | undefined;
  removeMember(shareId: string): void;
}

export function withMemberShares(store: ShareStore): MemberShareStore {
  const members = new Map<string, { record: ShareRecord; name: string; alive?: () => boolean }>();
  const own = (id: string) => members.get(id)?.record;
  return {
    get readable() {
      return store.readable;
    },
    list: () => [
      ...store.list(),
      ...[...members.values()].map(({ record }) => structuredClone(record)),
    ],
    get: (id) => (members.has(id) ? structuredClone(own(id)) : store.get(id)),
    update(change) {
      const saved = store.list();
      const mine = [...members.values()].map(({ record }) => structuredClone(record));
      const all = [...saved, ...mine];
      const before = JSON.stringify(saved);
      const result = change(all);
      const kept = all.filter((share) => !members.has(share.id));
      for (const share of all) {
        const entry = members.get(share.id);
        if (entry) entry.record = share;
      }
      // A teammate's share ends even when the file of links cannot be written.
      if (JSON.stringify(kept) !== before)
        store.update((shares) => {
          shares.splice(0, shares.length, ...kept);
        });
      return result;
    },
    addMember(record, name, alive) {
      members.set(record.id, { record: structuredClone(record), name, alive });
    },
    memberAlive: (id) => members.get(id)?.alive?.() !== false,
    memberName: (id) => members.get(id)?.name,
    removeMember: (id) => void members.delete(id),
  };
}
