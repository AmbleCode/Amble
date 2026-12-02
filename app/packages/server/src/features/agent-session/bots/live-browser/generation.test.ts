import { describe, expect, it, vi } from "vitest";
import {
  downgradeLiveBrowserGeneration,
  downgradeLiveBrowserRequest,
  SongLiveBrowserRequestSchema,
  SongLiveBrowserResultSchema,
} from "@getpaseo/protocol/song-live-browser";
import {
  BotsLiveBrowserHost,
  LiveBrowserControl,
  LiveBrowserSessionService,
  type LiveBrowserAccess,
  type LiveBrowserChannelPort,
} from "./index.js";

// ADR-0167: the control generation on the wire and the stale-view hand-back.

const access = (id: string, supportsGeneration: boolean): LiveBrowserAccess => ({
  principalId: id,
  ownerAllowed: () => true,
  supportsGeneration: () => supportsGeneration,
});

function setup() {
  const control = new LiveBrowserControl({
    audit: { startRun: vi.fn(async (b: unknown) => b) },
    store: { load: async () => [], save: async () => undefined },
    now: () => 1000,
  });
  const stream = { ack: vi.fn(), input: vi.fn(), close: vi.fn() };
  const channel: LiveBrowserChannelPort = {
    interactive: true,
    screenshot: vi.fn(),
    openStream: vi.fn(async () => stream),
  };
  const session = new LiveBrowserSessionService({
    control,
    channel,
    grantActive: async () => true,
  });
  const host = new BotsLiveBrowserHost({
    session,
    control,
    frames: { nearest: async () => null } as never,
    grantActive: async () => true,
  });
  const call = (a: LiveBrowserAccess, req: Record<string, unknown>) =>
    host.request(a, { botId: "bot1", ...req }, "conn-1");
  return { control, stream, call };
}

describe("generation on the wire", () => {
  it("is sent only to clients that advertise it, and still parses for them", async () => {
    const s = setup();
    const withCap = await s.call(access("dev-1", true), { action: "state" });
    expect(withCap.state.generation).toBe(0);
    expect(SongLiveBrowserResultSchema.safeParse(withCap).success).toBe(true);
    const without = await s.call(access("dev-1", false), { action: "state" });
    expect("generation" in without.state).toBe(false);
    expect(SongLiveBrowserResultSchema.safeParse(without).success).toBe(true);
  });

  it("rises on every change of holder and not on a no-op", async () => {
    const s = setup();
    const owner = access("dev-1", true);
    expect((await s.call(owner, { action: "take" })).state.generation).toBe(1);
    expect((await s.call(owner, { action: "take" })).state.generation).toBe(1);
    expect((await s.call(owner, { action: "release" })).state.generation).toBe(2);
  });

  it("downgrade helpers strip the new keys and leave everything else", async () => {
    const s = setup();
    const result = await s.call(access("dev-1", true), { action: "state" });
    const stripped = downgradeLiveBrowserGeneration(result);
    expect("generation" in stripped.state).toBe(false);
    expect(stripped.heldByYou).toBe(result.heldByYou);
    const req = { action: "release", botId: "b", expectedGeneration: 3 } as const;
    expect(downgradeLiveBrowserRequest(req)).toEqual({ action: "release", botId: "b" });
    const take = { action: "take", botId: "b" } as const;
    expect(downgradeLiveBrowserRequest(take)).toBe(take);
  });

  it("validates expectedGeneration", () => {
    const ok = { action: "release", botId: "b" };
    expect(SongLiveBrowserRequestSchema.safeParse(ok).success).toBe(true);
    expect(SongLiveBrowserRequestSchema.safeParse({ ...ok, expectedGeneration: 2 }).success).toBe(
      true,
    );
    for (const bad of [-1, 1.5, "2", null])
      expect(
        SongLiveBrowserRequestSchema.safeParse({ ...ok, expectedGeneration: bad }).success,
      ).toBe(false);
    expect(SongLiveBrowserRequestSchema.safeParse({ ...ok, extra: 1 }).success).toBe(false);
  });
});

describe("hand-back from a stale view", () => {
  it("a matching generation releases; an omitted one behaves as before", async () => {
    const s = setup();
    const a = access("dev-1", true);
    const taken = await s.call(a, { action: "take" });
    const done = await s.call(a, { action: "release", expectedGeneration: taken.state.generation });
    expect(done.state.holder).toBe("bot");
    await s.call(a, { action: "take" });
    expect((await s.call(a, { action: "release" })).state.holder).toBe("bot");
  });

  it("a hand-back, a re-take, then the stale hand-back leaves the new hold and its stream", async () => {
    const s = setup();
    const phone = access("phone", true);
    const desktop = access("desktop", true);
    const first = await s.call(desktop, { action: "take" });
    const seenByPhone = first.state.generation;
    await s.call(desktop, { action: "release" });
    await s.call(desktop, { action: "take" });
    s.stream.close.mockClear(); // the first hold's stream closed when it was handed back
    const stale = await s.call(phone, { action: "release", expectedGeneration: seenByPhone });
    expect(stale.state.holder).toBe("human");
    expect(stale.state.heldBy).toBe("desktop");
    expect(stale.heldByYou).toBe(false);
    expect(s.stream.close).not.toHaveBeenCalled();
  });

  it("a stale hand-back after the hold already ended is not an error", async () => {
    const s = setup();
    const a = access("dev-1", true);
    const taken = await s.call(a, { action: "take" });
    await s.call(a, { action: "release" });
    const late = await s.call(a, { action: "release", expectedGeneration: taken.state.generation });
    expect(late.state.holder).toBe("bot");
  });

  it("a Viewer is refused before any generation check", async () => {
    const s = setup();
    const viewer: LiveBrowserAccess = { principalId: "v", ownerAllowed: () => false };
    await expect(s.call(viewer, { action: "release", expectedGeneration: 0 })).rejects.toThrow(
      "SONG_LIVE_DENIED",
    );
  });

  it("a second Owner cannot take control from the first", async () => {
    const s = setup();
    await s.call(access("first", true), { action: "take" });
    await expect(s.call(access("second", true), { action: "take" })).rejects.toThrow(
      "SONG_LIVE_HELD_BY_OTHER",
    );
  });
});
