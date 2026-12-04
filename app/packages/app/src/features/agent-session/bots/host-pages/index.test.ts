import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SongPagesRequest } from "@getpaseo/protocol/song-pages";

const host = vi.hoisted(() => ({
  features: { songPages: true } as Record<string, boolean>,
  connected: true,
  client: null as null | { songPages: ReturnType<typeof vi.fn> },
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: {
    getState: () => ({ sessions: { host: { serverInfo: { features: host.features } } } }),
  },
}));
vi.mock("@/runtime/host-features", () => ({
  hostSupportsFeature: (info: { features?: Record<string, boolean> } | undefined, key: string) =>
    info?.features?.[key] === true,
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({
    getSnapshot: () => ({ connected: host.connected }),
    getClient: () => host.client,
  }),
  isHostRuntimeConnected: (snapshot: { connected: boolean }) => snapshot.connected,
}));

import { requestBotsPages, supportsBotsPages } from "./index";

const request = { action: "list_spaces" } as unknown as SongPagesRequest;

beforeEach(() => {
  host.features = { songPages: true };
  host.connected = true;
  host.client = { songPages: vi.fn(async () => ({ type: "spaces", spaces: [] })) };
});

describe("Spaces pages on a chosen computer", () => {
  it("is offered only by a connected computer that says it handles pages", () => {
    expect(supportsBotsPages("host")).toBe(true);
    expect(supportsBotsPages("other")).toBe(false);
    host.connected = false;
    expect(supportsBotsPages("host")).toBe(false);
    host.connected = true;
    host.features = {};
    expect(supportsBotsPages("host")).toBe(false);
  });

  it("sends the request to that computer's own client and returns its answer", async () => {
    await expect(requestBotsPages("host", request)).resolves.toEqual({
      type: "spaces",
      spaces: [],
    });
    expect(host.client!.songPages).toHaveBeenCalledWith(request);
  });

  it("refuses before sending when the computer cannot handle pages", async () => {
    host.features = {};
    await expect(requestBotsPages("host", request)).rejects.toThrow("SONG_PAGES_UNAVAILABLE");
    host.features = { songPages: true };
    const client = host.client;
    host.client = null;
    await expect(requestBotsPages("host", request)).rejects.toThrow("SONG_PAGES_UNAVAILABLE");
    expect(client!.songPages).not.toHaveBeenCalled();
  });

  it("reports an uncertain result, never a retry, when the connection changes mid-request", async () => {
    host.client!.songPages.mockImplementation(async () => {
      host.connected = false;
      return { type: "spaces", spaces: [] };
    });
    await expect(requestBotsPages("host", request)).rejects.toThrow("SONG_PAGES_RESULT_UNCERTAIN");
    expect(host.client!.songPages).toHaveBeenCalledTimes(1);

    host.connected = true;
    const first = host.client!;
    first.songPages.mockImplementation(async () => {
      host.client = { songPages: vi.fn() };
      return { type: "spaces", spaces: [] };
    });
    await expect(requestBotsPages("host", request)).rejects.toThrow("SONG_PAGES_RESULT_UNCERTAIN");
  });
});
