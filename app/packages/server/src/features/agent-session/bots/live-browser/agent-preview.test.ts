import { describe, expect, it, vi } from "vitest";
import { SongLiveBrowserResultSchema } from "@getpaseo/protocol/song-live-browser";
import { BotsLiveBrowserHost, LiveBrowserControl, type LiveBrowserAccess } from "./index.js";

const owner: LiveBrowserAccess = { principalId: "dev-1", ownerAllowed: () => true };
const viewer: LiveBrowserAccess = { principalId: "dev-2", ownerAllowed: () => false };
const PREVIEW = { browserId: "tab-1", workspaceId: "ws-1" };
const FRAME = {
  frameId: 1,
  dataBase64: "AAAA",
  mimeType: "image/jpeg" as const,
  width: 10,
  height: 10,
};

function setup() {
  const control = new LiveBrowserControl({
    audit: { startRun: async (binding: unknown) => binding },
    store: { load: async () => [], save: async () => undefined },
    now: () => 1000,
  });
  const view = vi.fn(async () => ({ preview: PREVIEW, frame: FRAME, paused: null }));
  const host = new BotsLiveBrowserHost({
    control,
    session: {
      interactive: false,
      state: (_access: unknown, input: { botId: string }) => control.get(input.botId),
      paused: () => null,
    } as never,
    frames: {} as never,
    grantActive: async () => false,
    activity: { view },
  });
  const request = (access: LiveBrowserAccess) =>
    host.request(access, { action: "preview", botId: "agent-a" }, "session-1");
  return { control, view, request };
}

describe("agent browser preview request", () => {
  it("gives an Owner the driven tab and its frame, with no computer grant needed", async () => {
    const { request, view } = setup();
    const result = await request(owner);
    expect(view).toHaveBeenCalledWith("agent-a");
    expect(result.preview).toEqual(PREVIEW);
    expect(result.frame).toEqual(FRAME);
    expect(SongLiveBrowserResultSchema.safeParse(result).success).toBe(true);
  });

  it("refuses anyone who is not an Owner before reading the browser", async () => {
    const { request, view } = setup();
    await expect(request(viewer)).rejects.toMatchObject({ code: "SONG_LIVE_DENIED" });
    expect(view).not.toHaveBeenCalled();
  });

  it("shows nothing while a person holds the browser", async () => {
    const { request, view, control } = setup();
    await control.take("agent-a", "dev-1", "session-1");
    const result = await request(owner);
    expect(result.preview).toBeNull();
    expect(result.frame).toBeNull();
    expect(view).not.toHaveBeenCalled();
  });
});
