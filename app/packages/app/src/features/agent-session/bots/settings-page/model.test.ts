import { describe, expect, it, vi } from "vitest";
import type {
  SongBotAccessRequest,
  SongBotAccessResult,
  SongBotAccessSnapshot,
} from "@getpaseo/protocol/song-connections";
import { emptyDotsData, type DotsData } from "../model";
import {
  botSettingsRows,
  createBotAccessModel,
  effectiveBotMode,
  type BotAccessChange,
} from "./model";

const revision = (letter: string) => letter.repeat(64);
const snapshot = (letter = "a", extra: Partial<SongBotAccessSnapshot> = {}) => ({
  revision: revision(letter),
  host: { mode: "off" as const },
  connections: [],
  bots: [],
  ...extra,
});
const answer = (access: SongBotAccessSnapshot): SongBotAccessResult => ({
  type: "bot-access",
  access,
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("computer-wide Bot settings", () => {
  it("loads, then saves each change against the view it was made on", async () => {
    const request = vi.fn(async (input: SongBotAccessRequest) =>
      answer(snapshot(input.action === "access_read" ? "a" : "b", { host: { mode: "ask" } })),
    );
    const model = createBotAccessModel({ request });
    expect(model.getState().status).toBe("loading");
    await model.load();
    expect(model.getState()).toMatchObject({ status: "loaded", error: null });
    await model.change({ action: "access_set_host", mode: "ask" });
    expect(request).toHaveBeenLastCalledWith({
      action: "access_set_host",
      mode: "ask",
      expectedRevision: revision("a"),
    });
    expect(model.getState().access?.revision).toBe(revision("b"));
  });

  it("sends one change at a time and never queues a second", async () => {
    const first = deferred<SongBotAccessResult>();
    const request = vi.fn(async (input: SongBotAccessRequest) =>
      input.action === "access_read" ? answer(snapshot()) : first.promise,
    );
    const model = createBotAccessModel({ request });
    await model.load();
    const change: BotAccessChange = { action: "access_set_host", mode: "allowed" };
    const saving = model.change(change);
    expect(model.getState().pending).toEqual(change);
    await model.change({ action: "access_set_host", mode: "off" });
    expect(request).toHaveBeenCalledTimes(2);
    first.resolve(answer(snapshot("b")));
    await saving;
    expect(model.getState().pending).toBeNull();
  });

  it("re-reads and says so when the settings changed elsewhere", async () => {
    let reads = 0;
    const request = vi.fn(async (input: SongBotAccessRequest) => {
      if (input.action !== "access_read") throw new Error("SONG_CONNECTIONS_CONFLICT");
      reads += 1;
      return answer(snapshot(reads === 1 ? "a" : "c"));
    });
    const model = createBotAccessModel({ request });
    await model.load();
    await model.change({ action: "access_set_host", mode: "off" });
    expect(model.getState()).toMatchObject({
      status: "loaded",
      error: "SONG_CONNECTIONS_CONFLICT",
      access: { revision: revision("c") },
    });
  });

  it("re-reads after a change whose outcome is unknown, without sending it again", async () => {
    let reads = 0;
    const request = vi.fn(async (input: SongBotAccessRequest) => {
      if (input.action !== "access_read") throw new Error("connection closed");
      reads += 1;
      return answer(snapshot(reads === 1 ? "a" : "d"));
    });
    const model = createBotAccessModel({ request });
    await model.load();
    await model.change({ action: "access_set_host", mode: "allowed" });
    expect(request.mock.calls.map(([input]) => input.action)).toEqual([
      "access_read",
      "access_set_host",
      "access_read",
    ]);
    expect(model.getState().error).toBe("SONG_CONNECTIONS_UNAVAILABLE");
  });

  it("is failed, not empty, when the settings cannot be read", async () => {
    const model = createBotAccessModel({
      request: async () => {
        throw new Error("SONG_CONNECTIONS_UNAVAILABLE");
      },
    });
    await model.load();
    expect(model.getState()).toMatchObject({
      status: "failed",
      access: null,
      error: "SONG_CONNECTIONS_UNAVAILABLE",
    });
  });

  it("ignores an answer that arrives after the page is gone", async () => {
    const read = deferred<SongBotAccessResult>();
    const model = createBotAccessModel({ request: async () => read.promise });
    const listener = vi.fn();
    model.subscribe(listener);
    const loading = model.load();
    model.dispose();
    listener.mockClear();
    read.resolve(answer(snapshot()));
    await loading;
    expect(listener).not.toHaveBeenCalled();
    expect(model.getState().access).toBeNull();
  });
});

describe("the Bot list", () => {
  const data: DotsData = {
    ...emptyDotsData(),
    dots: [
      { id: "here", name: "Researcher", instructions: "", spaceId: null },
      { id: "elsewhere", name: "Writer", instructions: "", spaceId: null },
      { id: "new", name: "", instructions: "", spaceId: null },
    ],
    chats: [
      {
        draftId: "a",
        dotId: "here",
        pageId: null,
        title: "A",
        createdAt: 1,
        serverId: "host",
        workspaceId: null,
        agentId: null,
      },
      {
        draftId: "b",
        dotId: "elsewhere",
        pageId: null,
        title: "B",
        createdAt: 1,
        serverId: "other",
        workspaceId: null,
        agentId: null,
      },
    ],
  };

  it("lists this computer's Bots, unplaced Bots and Bots only the computer knows", () => {
    const rows = botSettingsRows({
      data,
      serverId: "host",
      access: snapshot("a", {
        host: { mode: "allowed" },
        bots: [
          { dotId: "here", mode: "ask", connections: [{ name: "mail", enabled: true }] },
          { dotId: "unknown", mode: "allowed", connections: [] },
        ],
      }),
    });
    expect(rows).toEqual([
      { dotId: "here", name: "Researcher", mode: "ask", effective: "ask", connectionsOn: 1 },
      { dotId: "new", name: "", mode: "off", effective: "off", connectionsOn: 0 },
      { dotId: "unknown", name: null, mode: "allowed", effective: "allowed", connectionsOn: 0 },
    ]);
  });

  it("keeps a Bot that runs elsewhere when this computer holds settings for it", () => {
    const rows = botSettingsRows({
      data,
      serverId: "host",
      access: snapshot("a", {
        bots: [{ dotId: "elsewhere", mode: "allowed", connections: [] }],
      }),
    });
    expect(rows.map((row) => row.dotId)).toEqual(["here", "elsewhere", "new"]);
  });

  it("always applies the stricter of the computer and Bot settings", () => {
    expect(effectiveBotMode("off", "allowed")).toBe("off");
    expect(effectiveBotMode("allowed", "off")).toBe("off");
    expect(effectiveBotMode("ask", "allowed")).toBe("ask");
    expect(effectiveBotMode("allowed", "ask")).toBe("ask");
    expect(effectiveBotMode("allowed", "allowed")).toBe("allowed");
  });
});
