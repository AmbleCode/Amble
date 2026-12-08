import { expect, test } from "vitest";
import {
  BotSpecialistsRequestSchema,
  SharedBotSpecialistSchema,
  BotAccountSpecialistsRequestSchema,
} from "./bot-specialists.js";

const publish = {
  action: "publish",
  id: "researcher",
  requestId: "once",
  expectedRevision: 0,
  name: "Researcher",
  instructions: "Research and draft, never post.",
  minimumRole: "owner",
  projectId: null,
};
test("sharing is explicit and accepts only bounded definitions and existing roles", () => {
  expect(BotSpecialistsRequestSchema.parse(publish)).toEqual(publish);
  for (const patch of [
    { minimumRole: "viewer" },
    { credentials: "secret" },
    { policy: { connectedApps: true } },
    { expectedRevision: -1 },
    { instructions: "x".repeat(16001) },
    { name: " " },
  ])
    expect(BotSpecialistsRequestSchema.safeParse({ ...publish, ...patch }).success).toBe(false);
  expect(
    SharedBotSpecialistSchema.safeParse({
      id: "dot",
      name: "Researcher",
      instructions: "",
      minimumRole: "owner",
      projectId: null,
      revision: 1,
      shared: true,
      agentId: "private-chat",
    }).success,
  ).toBe(false);
});

test("account sharing requires a bounded expected account and never accepts caller-supplied authority", () => {
  const input = { userId: "11111111-1111-4111-8111-111111111111", request: publish };
  expect(BotAccountSpecialistsRequestSchema.parse(input)).toEqual(input);
  expect(
    BotAccountSpecialistsRequestSchema.safeParse({ ...input, userId: "../other-account" }).success,
  ).toBe(false);
  expect(BotAccountSpecialistsRequestSchema.safeParse({ ...input, owner: true }).success).toBe(
    false,
  );
});
