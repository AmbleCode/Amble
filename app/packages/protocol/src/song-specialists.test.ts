import { expect, test } from "vitest";
import {
  SongSpecialistsRequestSchema,
  SharedSongSpecialistSchema,
  SongAccountSpecialistsRequestSchema,
} from "./song-specialists.js";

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
  expect(SongSpecialistsRequestSchema.parse(publish)).toEqual(publish);
  for (const patch of [
    { minimumRole: "viewer" },
    { credentials: "secret" },
    { policy: { connectedApps: true } },
    { expectedRevision: -1 },
    { instructions: "x".repeat(16001) },
    { name: " " },
  ])
    expect(SongSpecialistsRequestSchema.safeParse({ ...publish, ...patch }).success).toBe(false);
  expect(
    SharedSongSpecialistSchema.safeParse({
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
  expect(SongAccountSpecialistsRequestSchema.parse(input)).toEqual(input);
  expect(
    SongAccountSpecialistsRequestSchema.safeParse({ ...input, userId: "../other-account" }).success,
  ).toBe(false);
  expect(SongAccountSpecialistsRequestSchema.safeParse({ ...input, owner: true }).success).toBe(
    false,
  );
});
