import { expect, test } from "vitest";
import type { BotDocument } from "@getpaseo/protocol/bots";
import {
  applyChordsBotAssignment,
  applyChordsBotMascot,
  ChordsBotAssignmentError,
  chordsBotAssignmentRow,
  removeChordsBotFromDocument,
} from "./management.js";

function expectCode(run: () => unknown, code: string) {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ChordsBotAssignmentError);
    expect((error as ChordsBotAssignmentError).code).toBe(code);
    return;
  }
  throw new Error(`Expected ${code}`);
}

function document(): BotDocument {
  return {
    version: 1,
    bots: [
      {
        id: "dot-researcher",
        name: "Researcher",
        instructions: "Find threads",
        spaceId: null,
        authorizedSpaceIds: [],
      },
      {
        id: "dot-writer",
        name: "Writer",
        instructions: "Draft replies",
        spaceId: null,
      },
    ],
    spaces: [
      { id: "space-notes", name: "Notes", description: "" },
      { id: "space-archive", name: "Archive", description: "" },
    ],
    projects: [
      {
        id: "project-launch",
        name: "Launch",
        spaceId: "space-notes",
        dotIds: [],
      },
      {
        id: "project-research",
        name: "Research",
        spaceId: null,
        dotIds: ["dot-writer"],
      },
    ],
    chats: [
      {
        draftId: "chat-1",
        dotId: "dot-researcher",
        pageId: null,
        title: "First task",
        createdAt: 1,
        serverId: "host",
        workspaceId: "workspace",
        agentId: "agent-researcher",
      },
    ],
  };
}

test("assigning a project and default Space updates only the named bot", () => {
  const next = applyChordsBotAssignment(document(), "dot-researcher", {
    addProjectIds: ["project-launch"],
    spaceId: "space-notes",
  });
  expect(next.bots.find((bot) => bot.id === "dot-researcher")).toMatchObject({
    spaceId: "space-notes",
    authorizedSpaceIds: ["space-notes"],
  });
  expect(
    next.projects.find((project) => project.id === "project-launch")?.dotIds,
  ).toEqual(["dot-researcher"]);
  expect(next.bots.find((bot) => bot.id === "dot-writer")).toEqual(
    document().bots.find((bot) => bot.id === "dot-writer"),
  );
  expect(chordsBotAssignmentRow(next, "dot-researcher")).toEqual({
    spaceId: "space-notes",
    authorizedSpaceIds: ["space-notes"],
    projectIds: ["project-launch"],
    synced: true,
    mascot: null,
  });
});

test("revoking the default Space clears it without touching other authorized Spaces", () => {
  const before = applyChordsBotAssignment(document(), "dot-researcher", {
    spaceId: "space-notes",
    authorizeSpaceIds: ["space-archive"],
  });
  const after = applyChordsBotAssignment(before, "dot-researcher", {
    revokeSpaceIds: ["space-notes"],
  });
  expect(after.bots.find((bot) => bot.id === "dot-researcher")).toMatchObject({
    spaceId: null,
    authorizedSpaceIds: ["space-archive"],
  });
});

test("removing a project assignment keeps Space access intact", () => {
  const assigned = applyChordsBotAssignment(document(), "dot-researcher", {
    addProjectIds: ["project-launch"],
    spaceId: "space-notes",
  });
  const removed = applyChordsBotAssignment(assigned, "dot-researcher", {
    removeProjectIds: ["project-launch"],
  });
  expect(
    removed.projects.find((project) => project.id === "project-launch")?.dotIds,
  ).toEqual([]);
  expect(removed.bots.find((bot) => bot.id === "dot-researcher")?.spaceId).toBe(
    "space-notes",
  );
});

test.each([
  ["CHORDS_BOT_NOT_SYNCED", { addProjectIds: ["project-launch"] }],
  ["CHORDS_BOT_PROJECT_NOT_FOUND", { addProjectIds: ["missing-project"] }],
  ["CHORDS_BOT_SPACE_NOT_FOUND", { spaceId: "missing-space" }],
  [
    "CHORDS_BOT_ASSIGNMENT_INVALID",
    { addProjectIds: ["project-launch"], removeProjectIds: ["project-launch"] },
  ],
  [
    "CHORDS_BOT_ASSIGNMENT_INVALID",
    { authorizeSpaceIds: ["space-notes"], revokeSpaceIds: ["space-notes"] },
  ],
  [
    "CHORDS_BOT_ASSIGNMENT_INVALID",
    { spaceId: "space-notes", revokeSpaceIds: ["space-notes"] },
  ],
] as const)("rejects %s without writing", (code, input) => {
  const dotId =
    code === "CHORDS_BOT_NOT_SYNCED" ? "missing-bot" : "dot-researcher";
  const before = JSON.stringify(document());
  expectCode(() => applyChordsBotAssignment(document(), dotId, input), code);
  expect(JSON.stringify(document())).toBe(before);
});

test("removing a bot keeps the canonical conversation link out but not other bots or projects", () => {
  const next = removeChordsBotFromDocument(document(), "dot-writer");
  expect(next.bots.map((bot) => bot.id)).toEqual(["dot-researcher"]);
  expect(next.chats.map((chat) => chat.dotId)).toEqual(["dot-researcher"]);
  expect(
    next.projects.find((project) => project.id === "project-research")?.dotIds,
  ).toEqual([]);
  expectCode(
    () => removeChordsBotFromDocument(next, "dot-writer"),
    "CHORDS_BOT_NOT_SYNCED",
  );
});

test("an unsynced bot reports no assignment instead of inventing one", () => {
  expect(chordsBotAssignmentRow(document(), "dot-unknown")).toEqual({
    spaceId: null,
    authorizedSpaceIds: [],
    projectIds: [],
    synced: false,
    mascot: null,
  });
});

test("the assignment row reports a Bot's Pet so set_bot_pet can be checked", () => {
  const withPet = applyChordsBotMascot(document(), "dot-writer", "yoimiya");
  expect(chordsBotAssignmentRow(withPet, "dot-writer").mascot).toBe(
    "mypet:yoimiya",
  );
  expect(chordsBotAssignmentRow(withPet, "dot-researcher").mascot).toBeNull();
  expect(
    chordsBotAssignmentRow(
      applyChordsBotMascot(withPet, "dot-writer", null),
      "dot-writer",
    ).mascot,
  ).toBeNull();
});
