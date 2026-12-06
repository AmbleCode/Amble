import { expect, test } from "vitest";
import {
  BOT_AGENT_DESCRIPTOR_LABEL,
  readBotAgentDescriptor,
  BotCreationIntentSchema,
} from "./bot-creation.js";

test("Bot discovery accepts bounded descriptive metadata and no grant fields", () => {
  const descriptor = {
    version: 1,
    dotId: "bot-1",
    name: "Researcher",
    instructions: "Research and draft",
    createdAt: 123,
  };
  expect(
    readBotAgentDescriptor({ [BOT_AGENT_DESCRIPTOR_LABEL]: JSON.stringify(descriptor) }),
  ).toEqual(descriptor);
  for (const raw of [
    "{invalid",
    " ".repeat(100001),
    JSON.stringify({ ...descriptor, policy: { research: true } }),
    JSON.stringify({ ...descriptor, name: "" }),
    JSON.stringify({ ...descriptor, instructions: "x".repeat(16001) }),
  ])
    expect(readBotAgentDescriptor({ [BOT_AGENT_DESCRIPTOR_LABEL]: raw })).toBeNull();
  expect(readBotAgentDescriptor(undefined)).toBeNull();
});

test("descriptive agent metadata cannot substitute for an authorized initial Bot intent", () => {
  expect(
    BotCreationIntentSchema.safeParse({
      version: 1,
      dotId: "bot-1",
      name: "Researcher",
      instructions: "Research",
      createdAt: 123,
    }).success,
  ).toBe(false);
});
