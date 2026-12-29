import { describe, expect, it, vi } from "vitest";
import { createWatchReplySync, WATCH_REPLY_WAIT_MS, type WatchReplyChat } from "./reply-sync";

function fixture() {
  let chats: WatchReplyChat[] = [
    { serverId: "host", agentId: "agent", stamp: "1|idle", running: false, ready: false },
  ];
  const fetch = vi.fn(async (_serverId: string, _agentId: string) => "Done.");
  const changed = vi.fn();
  const sync = createWatchReplySync({ chats: () => chats, fetch, changed });
  return {
    sync,
    fetch,
    changed,
    set: (next: Partial<WatchReplyChat>) => {
      chats = [{ ...chats[0]!, ...next }];
    },
  };
}

describe("watch reply catch-up", () => {
  it("reads only chats the watch follows or lists as ready", async () => {
    const f = fixture();
    await f.sync.sync();
    expect(f.fetch).not.toHaveBeenCalled();
    f.set({ ready: true });
    await f.sync.sync();
    expect(f.fetch).toHaveBeenCalledTimes(1);
  });

  it("reads a followed chat once per change, after its turn ends", async () => {
    const f = fixture();
    f.sync.follow("host", "agent");
    f.set({ running: true, stamp: "2|running" });
    await f.sync.sync();
    expect(f.fetch).not.toHaveBeenCalled();
    f.set({ running: false, stamp: "3|idle" });
    await f.sync.sync();
    await f.sync.sync();
    expect(f.fetch).toHaveBeenCalledTimes(1);
    expect(f.changed).toHaveBeenCalledTimes(1);
    expect(f.sync.reply("host", "agent", "3|idle", "old reply")).toBe("Done.");
  });

  it("leaves newer messages the phone holds in place", async () => {
    const f = fixture();
    f.sync.follow("host", "agent");
    await f.sync.sync();
    expect(f.sync.reply("host", "agent", "4|running", "newer reply")).toBe("newer reply");
    expect(f.sync.reply("host", "agent", "4|running", "")).toBe("Done.");
    expect(f.sync.reply("host", "other", "1|idle", "held")).toBe("held");
  });

  it("tries again after a failed read", async () => {
    const f = fixture();
    f.sync.follow("host", "agent");
    f.fetch.mockRejectedValueOnce(new Error("offline"));
    await f.sync.sync();
    await f.sync.sync();
    expect(f.fetch).toHaveBeenCalledTimes(2);
    expect(f.sync.reply("host", "agent", "1|idle", "")).toBe("Done.");
  });

  it("does not hold the watch's answer for a slow computer", async () => {
    vi.useFakeTimers();
    try {
      const f = fixture();
      f.sync.follow("host", "agent");
      f.fetch.mockImplementation(() => new Promise<string>(() => {}));
      let settled = false;
      const waiting = f.sync.sync().then(() => {
        settled = true;
        return undefined;
      });
      await vi.advanceTimersByTimeAsync(WATCH_REPLY_WAIT_MS);
      await waiting;
      expect(settled).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
