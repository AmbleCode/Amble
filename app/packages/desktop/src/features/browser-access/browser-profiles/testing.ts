import type { CookieStore, ProfileCookie } from "./cookies.js";
import type { BrowserProfilesDependencies, ProfilesMetadata, ProfileSession } from "./manager.js";

export function cookie(domain: string, name = "session", value = "old"): ProfileCookie {
  return {
    domain,
    name,
    value,
    path: "/",
    secure: true,
    httpOnly: true,
    hostOnly: !domain.startsWith("."),
    sameSite: "lax",
  };
}

export class MemoryCookies implements CookieStore {
  values: ProfileCookie[] = [];
  writes: ProfileCookie[] = [];
  removes: ProfileCookie[] = [];
  failNextWrite = false;
  failEveryWrite = false;
  async get(_filter: Record<string, never> = {}) {
    return structuredClone(this.values);
  }
  async set(input: Parameters<CookieStore["set"]>[0]) {
    if (this.failNextWrite || this.failEveryWrite) {
      this.failNextWrite = false;
      throw new Error("sensitive cookie content");
    }
    const next: ProfileCookie = {
      ...input,
      domain: input.domain ?? new URL(input.url).hostname,
      hostOnly: !input.domain,
    };
    this.values = this.values.filter(
      (item) =>
        !(item.domain === next.domain && item.path === next.path && item.name === next.name),
    );
    this.values.push(next);
    this.writes.push(next);
  }
  async remove(input: ProfileCookie) {
    this.removes.push(input);
    this.values = this.values.filter(
      (item) =>
        !(item.domain === input.domain && item.path === input.path && item.name === input.name),
    );
  }
  async flushStore() {}
  async withTransaction<T>(operation: (store: CookieStore) => Promise<T>): Promise<T> {
    return operation(this);
  }
}

export function fixture(initial: unknown = null) {
  const sessions = new Map<string, ProfileSession & { cookies: MemoryCookies; clears: number }>();
  const guests = new Map<string, number>();
  let metadata: unknown = initial;
  let sequence = 0;
  let now = 2_000_000_000_000;
  let failSave = false;
  const deps: BrowserProfilesDependencies = {
    store: {
      load: async () => structuredClone(metadata),
      save: async (next: ProfilesMetadata) => {
        if (failSave) throw new Error("private path");
        metadata = structuredClone(next);
      },
    },
    fromPartition(partition) {
      if (!sessions.has(partition)) {
        const session = {
          cookies: new MemoryCookies(),
          clears: 0,
          async clearStorageData() {
            this.clears++;
            this.cookies.values = [];
          },
          async clearCache() {},
          async clearAuthCache() {},
        };
        sessions.set(partition, session);
      }
      return sessions.get(partition)!;
    },
    activeGuests: (partition) => guests.get(partition) ?? 0,
    initializePartition: async () => {},
    now: () => now,
    newId: () => `123e4567-e89b-42d3-a456-${String(++sequence).padStart(12, "0")}`,
  };
  return {
    deps,
    sessions,
    guests,
    metadata: () => metadata,
    advance: (ms: number) => {
      now += ms;
    },
    failSave: () => {
      failSave = true;
    },
  };
}
