import { describe, expect, test } from "vitest";
import { SongBotDocumentSchema } from "@getpaseo/protocol/song-bots";
import { emptyDotsData, readDotsData } from "../model";
import {
  acceptableToComputer,
  deviceDocument,
  documentIds,
  mergeHostDocument,
  emptyHostDocument,
  rebaseHostDocument,
  composeForComputer,
} from "./document";

const space = (id: string) => ({ id, name: id, description: "" });
const bot = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  name: id,
  instructions: "x",
  spaceId: null,
  ...extra,
});
const chat = (draftId: string, dotId: string, extra: Record<string, unknown> = {}) => ({
  draftId,
  dotId,
  pageId: null,
  title: "t",
  createdAt: 1,
  serverId: null,
  workspaceId: null,
  agentId: null,
  ...extra,
});
function device(over: Record<string, unknown>) {
  return readDotsData({ ...emptyDotsData(), ...over });
}

describe("device-only fields never travel", () => {
  const data = device({
    dots: [bot("b1", { readAloud: true, voice: "Zira" })],
    chats: [chat("c1", "b1", { archivedAt: 5 })],
  });

  test("the document sent to the computer passes its strict schema", () => {
    const sent = deviceDocument(data);
    expect(sent.bots[0]).not.toHaveProperty("readAloud");
    expect(sent.bots[0]).not.toHaveProperty("voice");
    expect(sent.chats[0]).not.toHaveProperty("archivedAt");
    expect(SongBotDocumentSchema.safeParse(sent).success).toBe(true);
    // The device copy itself is untouched.
    expect(data.dots[0]).toMatchObject({ readAloud: true, voice: "Zira" });
  });

  test("a bot the computer changed keeps this device's own fields", () => {
    const base = deviceDocument(data);
    const remote = { ...base, bots: [{ ...base.bots[0], name: "renamed on the computer" }] };
    for (const merged of [
      mergeHostDocument(data, base, remote),
      rebaseHostDocument(data, base, remote),
    ]) {
      expect(merged?.dots[0]).toMatchObject({
        name: "renamed on the computer",
        readAloud: true,
        voice: "Zira",
      });
      expect(merged?.chats[0]).toMatchObject({ archivedAt: 5 });
    }
  });

  test("using a device-only field does not look like an edit the computer must review", () => {
    const base = deviceDocument(data);
    const remote = { ...base, bots: [{ ...base.bots[0], name: "new name" }] };
    // Unchanged on this device apart from its own fields, so the computer's row simply wins.
    expect(mergeHostDocument(data, base, remote)).not.toBeNull();
  });
});

describe("what is sent never points at rows the computer does not have", () => {
  const data = device({
    spaces: [space("shared"), space("device-only")],
    dots: [
      bot("shared-bot", { spaceId: "shared", authorizedSpaceIds: ["shared"] }),
      bot("device-bot", { spaceId: "device-only", authorizedSpaceIds: ["device-only"] }),
    ],
    projects: [
      { id: "p", name: "P", spaceId: "device-only", dotIds: ["shared-bot", "device-bot"] },
    ],
    chats: [chat("c-shared", "shared-bot"), chat("c-device", "device-bot")],
  });
  const tracked = {
    bots: ["shared-bot"],
    spaces: ["shared"],
    projects: ["p"],
    chats: ["c-shared", "c-device"],
  };

  test("a project, Space or chat that depends on a device-only row is trimmed", () => {
    const sent = composeForComputer({
      data,
      tracked,
      remote: emptyHostDocument(),
      serverId: "host",
      owns: () => true,
    });
    expect(SongBotDocumentSchema.safeParse(sent).success).toBe(true);
    expect(sent.projects).toEqual([{ id: "p", name: "P", spaceId: null, dotIds: ["shared-bot"] }]);
    expect(sent.chats.map((row) => row.draftId)).toEqual(["c-shared"]);
    expect(sent.bots[0]).toMatchObject({ spaceId: "shared" });
  });

  test("it never adds access", () => {
    const sent = acceptableToComputer({
      version: 1,
      bots: [
        bot("a", { spaceId: "s1", authorizedSpaceIds: [] }),
        bot("b", { spaceId: "gone", authorizedSpaceIds: ["s1", "gone", "s1"] }),
      ],
      spaces: [space("s1")],
      projects: [],
      chats: [],
    });
    expect(sent.bots[0]).toMatchObject({ spaceId: null, authorizedSpaceIds: [] });
    expect(sent.bots[1]).toMatchObject({ spaceId: null, authorizedSpaceIds: ["s1"] });
  });

  test("the tracked ids still describe the device copy", () => {
    expect(documentIds(deviceDocument(data)).bots).toEqual(["shared-bot", "device-bot"]);
  });
});

describe("merging the computer's Bots mends instead of failing", () => {
  test("a computer project that lists a bot this device lacks does not throw", () => {
    const local = device({ spaces: [space("s")] });
    const base = deviceDocument(local);
    const remote = {
      ...base,
      projects: [{ id: "p", name: "P", spaceId: "s", dotIds: ["not-on-this-device"] }],
    };
    const merged = rebaseHostDocument(local, base, remote);
    expect(merged.projects).toEqual([{ id: "p", name: "P", spaceId: "s", dotIds: [] }]);
  });

  test("a device with no sync record does not overwrite the computer's row", () => {
    const local = device({ dots: [bot("b", { mascot: "creature-ram" })] });
    const remote = { ...deviceDocument(local), bots: [bot("b", { mascot: "mypet:jett" })] };
    const merged = rebaseHostDocument(local, emptyHostDocument(), remote);
    expect(merged.dots[0]?.mascot).toBe("mypet:jett");
  });
});
