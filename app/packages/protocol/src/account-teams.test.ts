import { expect, test } from "vitest";
import { PeopleRequestSchema, PeopleResponseSchema, peopleFailure } from "./account-teams.js";

const id = "11111111-1111-4111-8111-111111111111";
const request = {
  userId: id,
  command: {
    kind: "addTask",
    teamId: id,
    revision: 0,
    taskId: id,
    title: "Review",
    description: "",
    criteria: ["Keyboard controls work"],
    assigneeId: id,
    workspace: { hostId: "host-a", workspaceId: "workspace-a", name: "App" },
  },
};

test("accepts an exact workspace-labelled assignment without granting execution", () => {
  expect(PeopleRequestSchema.parse(request)).toEqual(request);
  for (const extra of [
    { token: "secret" },
    { senderId: id },
    { runAgent: true },
    { role: "owner" },
  ]) {
    expect(
      PeopleRequestSchema.safeParse({ ...request, command: { ...request.command, ...extra } })
        .success,
    ).toBe(false);
  }
  expect(
    PeopleRequestSchema.safeParse({
      ...request,
      command: {
        ...request.command,
        workspace: { ...request.command.workspace, path: "/private" },
      },
    }).success,
  ).toBe(false);
});

test("bounds names, task content, membership and revision", () => {
  for (const extra of [
    { revision: -1 },
    { revision: 2147483648 },
    { title: "x".repeat(161) },
    { description: "x".repeat(4097) },
    { criteria: Array(31).fill("check") },
  ]) {
    expect(
      PeopleRequestSchema.safeParse({ ...request, command: { ...request.command, ...extra } })
        .success,
    ).toBe(false);
  }
  const reply = {
    userId: id,
    teams: [],
    invite: null,
    board: {
      id,
      name: "Team",
      ownerId: id,
      revision: 0,
      tasks: [],
      members: Array(1001).fill({ userId: id, name: "Person" }),
    },
  };
  expect(PeopleResponseSchema.safeParse(reply).success).toBe(false);
  expect(
    PeopleResponseSchema.safeParse({
      userId: id,
      teams: [],
      board: null,
      invite: null,
      accessToken: "secret",
    }).success,
  ).toBe(false);
});

test("projects errors to exact codes without leaking original error data", () => {
  const error = new Error("TEAMS_PEOPLE_DENIED: private backend detail", {
    cause: new Error("secret"),
  });
  const safe = peopleFailure(error);
  expect(safe.message).toBe("TEAMS_PEOPLE_UNAVAILABLE");
  expect(safe.cause).toBeUndefined();
  expect(peopleFailure(new Error("TEAMS_PEOPLE_STALE")).message).toBe("TEAMS_PEOPLE_STALE");
});
