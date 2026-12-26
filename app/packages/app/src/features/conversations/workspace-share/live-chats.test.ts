// The joined chats the sidebar lists: one connection each, gone once the share is over.
import { afterEach, describe, expect, it, vi } from "vitest";
import { memory, relay, secret, stand } from "./guest-test-host";
import { createLiveChats, EXPIRY_GRACE_MS } from "./live-chats";
import type { SavedChats, SavedSharedChat } from "./saved-chats";

const chat = (shareId: string, over: Partial<SavedSharedChat> = {}): SavedSharedChat => ({
  shareId,
  secret,
  relay,
  workspaceLabel: "My app",
  title: "Login fix",
  expiresAt: Date.now() + 60_000,
  ...over,
});

async function started(host: ReturnType<typeof stand>, ...saved: SavedSharedChat[]) {
  const chats: SavedChats = memory();
  for (const one of saved) await chats.save(one);
  const live = createLiveChats(host.ports, chats);
  await live.start();
  const ids = () => live.snapshot().chats.map((entry) => entry.shareId);
  const ready = () =>
    vi.waitFor(() =>
      expect(live.snapshot().chats.every((entry) => entry.state.phase === "ready")).toBe(true),
    );
  const left = async () => (await chats.list()).map((entry) => entry.shareId);
  return { live, chats, ids, ready, left };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("SC-G1 to SC-G3 joined shared chats", () => {
  it("keeps two shares from one computer apart", async () => {
    const host = stand();
    const { live, ids, ready, left } = await started(host, chat("one"), chat("two"));
    await ready();
    expect(ids()).toEqual(["one", "two"]);
    await live.leave("one");
    expect(ids()).toEqual(["two"]);
    expect(await left()).toEqual(["two"]);
    expect(live.snapshot().ended).toEqual([]);
    await live.leave("two");
  });

  it("closes a chat the owner stopped, forgets its link and keeps the unsent message", async () => {
    const host = stand();
    const { live, ids, ready, left } = await started(host, chat("one"));
    await ready();
    live.setDraft("one", "half a thought");
    host.last().push({ type: "amble.workspace-share.closed", code: "WORKSPACE_SHARE_ENDED" });
    await vi.waitFor(() => expect(ids()).toEqual([]));
    await vi.waitFor(async () => expect(await left()).toEqual([]));
    expect(live.snapshot().ended).toEqual([
      { shareId: "one", title: "Login fix", expired: false, draft: "half a thought" },
    ]);
    live.dismiss("one");
    expect(live.snapshot().ended).toEqual([]);
  });

  it("removes at start a link revoked while the app was closed", async () => {
    const host = stand({ refuse: () => "WORKSPACE_SHARE_ENDED" });
    const { ids, left } = await started(host, chat("one"));
    await vi.waitFor(async () => expect(await left()).toEqual([]));
    expect(ids()).toEqual([]);
  });

  it("removes at start a link that ran out while its computer is unreachable", async () => {
    const host = stand();
    host.ports.open = async () => {
      throw new Error("offline");
    };
    host.ports.retryMs = [];
    const { ids, left } = await started(
      host,
      chat("old", { expiresAt: Date.now() - 1000 }),
      chat("current"),
    );
    await vi.waitFor(() => expect(ids()).toEqual(["current"]));
    await vi.waitFor(async () => expect(await left()).toEqual(["current"]));
  });

  it("keeps a link the computer renewed while the app was closed", async () => {
    const host = stand();
    const { live, ids, ready } = await started(host, chat("one", { expiresAt: Date.now() - 1000 }));
    await ready();
    expect(ids()).toEqual(["one"]);
    await live.leave("one");
  });

  it("drops an ended row an older app left behind, without connecting", async () => {
    const host = stand();
    const { ids, left } = await started(host, chat("one", { ended: "expired", secret: "" }));
    expect(ids()).toEqual([]);
    expect(await left()).toEqual([]);
    expect(host.connections).toEqual([]);
  });

  it("follows a later end time, and closes itself if a computer never says the share ran out", async () => {
    vi.useFakeTimers();
    const host = stand({ expiresAt: Date.now() + 60_000 });
    const { live, ids, left } = await started(host, chat("one"));
    await vi.advanceTimersByTimeAsync(10);
    const renewed = Date.now() + 3 * 60_000;
    host.last().push({
      type: "amble.workspace-share.status",
      status: "idle",
      expiresAt: renewed,
    });
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(ids()).toEqual(["one"]);
    await vi.advanceTimersByTimeAsync(60_000 + EXPIRY_GRACE_MS);
    expect(ids()).toEqual([]);
    expect(await left()).toEqual([]);
    expect(live.snapshot().ended[0]?.expired).toBe(true);
  });
});
