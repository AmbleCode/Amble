import { expect, test } from "vitest";
import {
  SONG_AGENT_DESCRIPTOR_LABEL,
  readSongAgentDescriptor,
  SongCreationIntentSchema,
} from "./song-creation.js";

test("Song discovery accepts bounded descriptive metadata and no grant fields", () => {
  const descriptor = {
    version: 1,
    dotId: "song-1",
    name: "Researcher",
    instructions: "Research and draft",
    createdAt: 123,
  };
  expect(
    readSongAgentDescriptor({ [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify(descriptor) }),
  ).toEqual(descriptor);
  for (const raw of [
    "{invalid",
    " ".repeat(100001),
    JSON.stringify({ ...descriptor, policy: { research: true } }),
    JSON.stringify({ ...descriptor, name: "" }),
    JSON.stringify({ ...descriptor, instructions: "x".repeat(16001) }),
  ])
    expect(readSongAgentDescriptor({ [SONG_AGENT_DESCRIPTOR_LABEL]: raw })).toBeNull();
  expect(readSongAgentDescriptor(undefined)).toBeNull();
});

test("descriptive agent metadata cannot substitute for an authorized initial Song intent", () => {
  expect(
    SongCreationIntentSchema.safeParse({
      version: 1,
      dotId: "song-1",
      name: "Researcher",
      instructions: "Research",
      createdAt: 123,
    }).success,
  ).toBe(false);
});
