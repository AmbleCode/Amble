import { expect, test } from "vitest";
import { emptyDotsData, type DotsData } from "./model";
import { boardEntries, boardEntryKeys, savedBoardEntries } from "./board-list-model";

function fixture(overrides: Partial<DotsData> = {}): DotsData {
  return {
    ...emptyDotsData(),
    dots: [
      { id: "alpha", name: "Alpha", instructions: "", spaceId: null },
      { id: "beta", name: "Beta", instructions: "", spaceId: null },
      { id: "gamma", name: "Gamma", instructions: "", spaceId: null },
    ],
    projects: [{ id: "launch", name: "Launch", spaceId: null, dotIds: ["alpha"] }],
    chats: [
      {
        draftId: "alpha-1",
        dotId: "alpha",
        pageId: null,
        title: "Alpha chat",
        createdAt: 10,
        serverId: null,
        workspaceId: null,
        agentId: null,
      },
      {
        draftId: "beta-1",
        dotId: "beta",
        pageId: null,
        title: "Beta chat",
        createdAt: 30,
        serverId: null,
        workspaceId: null,
        agentId: null,
      },
      {
        draftId: "gamma-1",
        dotId: "gamma",
        pageId: null,
        title: "Gamma chat",
        createdAt: 20,
        serverId: null,
        workspaceId: null,
        agentId: null,
      },
    ],
    ...overrides,
  };
}

test("without a saved order the Messages list stays newest first", () => {
  expect(boardEntryKeys(boardEntries(fixture()))).toEqual([
    "bot:beta",
    "bot:gamma",
    "project:launch",
    "bot:alpha",
  ]);
});

test("a project's Coordinator has no bot row and its chat is the project's latest", () => {
  const base = fixture();
  const entries = boardEntries({
    ...base,
    dots: [
      ...base.dots,
      { id: "coordinator-launch", name: "Launch Coordinator", instructions: "", spaceId: null },
    ],
    chats: [
      ...base.chats,
      {
        draftId: "coord-1",
        dotId: "coordinator-launch",
        pageId: null,
        title: "Plan",
        createdAt: 40,
        serverId: null,
        workspaceId: null,
        agentId: null,
      },
    ],
  });
  expect(boardEntryKeys(entries)).toEqual(["project:launch", "bot:beta", "bot:gamma", "bot:alpha"]);
  expect(entries[0]).toMatchObject({ kind: "project", latest: { draftId: "coord-1" } });
});

test("a saved device order wins and rows it omits keep the recency order", () => {
  const ordered = boardEntries(
    fixture({ messageOrder: ["bot:gamma", "project:launch", "bot:alpha"] }),
  );
  expect(boardEntryKeys(ordered)).toEqual(["bot:gamma", "project:launch", "bot:alpha", "bot:beta"]);
});

test("a stale row in the saved order is ignored without hiding current rows", () => {
  expect(
    boardEntryKeys(
      boardEntries(fixture({ messageOrder: ["bot:removed", "bot:alpha", "bot:beta"] })),
    ),
  ).toEqual(["bot:alpha", "bot:beta", "bot:gamma", "project:launch"]);
});

test("with the team listed, a project's Bots follow its row and are not saved in the order", () => {
  const data = fixture({
    projects: [{ id: "launch", name: "Launch", spaceId: null, dotIds: ["alpha", "beta"] }],
  });
  const entries = boardEntries(data, { team: true });
  expect(boardEntryKeys(entries)).toEqual([
    "project:launch",
    "member:launch:alpha",
    "member:launch:beta",
    "bot:gamma",
  ]);
  expect(boardEntryKeys(savedBoardEntries(entries))).toEqual(["project:launch", "bot:gamma"]);
});

test("a Bot in two projects is listed under both, the second time as a repeat", () => {
  const data = fixture({
    projects: [
      { id: "launch", name: "Launch", spaceId: null, dotIds: ["alpha"] },
      { id: "ops", name: "Ops", spaceId: null, dotIds: ["alpha"] },
    ],
  });
  const rows = boardEntries(data, { team: true }).filter(
    (entry) => entry.kind === "bot" && entry.id === "alpha",
  );
  expect(rows.map((entry) => entry.kind === "bot" && entry.repeat)).toEqual([false, true]);
});

test("a pinned or hidden project member keeps its own place", () => {
  const data = fixture({
    projects: [{ id: "launch", name: "Launch", spaceId: null, dotIds: ["alpha", "beta"] }],
  });
  const keys = boardEntryKeys(
    boardEntries(data, { team: true, pinned: new Set(["beta"]), hidden: new Set(["alpha"]) }),
  );
  expect(keys).toEqual(["bot:beta", "project:launch", "bot:gamma"]);
});
