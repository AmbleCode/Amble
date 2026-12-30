import { expect, test, vi } from "vitest";
import { savedDefaultForTyped } from "./saved-default.js";

type Message = Parameters<typeof savedDefaultForTyped>[0]["message"];

async function resolve(message: Partial<Message>, busy = true) {
  const savedDefault = vi.fn(async () => "queue" as const);
  const result = await savedDefaultForTyped({
    message: { text: "next", ...message },
    busy,
    savedDefault,
  });
  return { result, savedDefault };
}

test.each([
  ["no behaviour, as the CLI and older apps may send", {}],
  ["the sender's standing setting", { activeTurnBehavior: "steer", behaviorFromSettings: true }],
])("applies to a message with %s", async (_name, message) => {
  expect((await resolve(message)).result).toBe("queue");
});

test.each([
  ["a choice made for the message", { activeTurnBehavior: "interrupt" }],
  ["an agent sender", { sourceAgentId: "caller" }],
  ["a worker follow-up", { safeFollowup: true }],
  ["a command", { text: "/goal pause" }],
  ["a mode change", { sessionMode: "plan" }],
  ["Manager mode", { taskMode: "manager" }],
])("leaves %s as sent", async (_name, message) => {
  expect((await resolve(message)).result).toBeUndefined();
});

test("does not read the preference for an idle chat", async () => {
  const { result, savedDefault } = await resolve({}, false);
  expect(result).toBeUndefined();
  expect(savedDefault).not.toHaveBeenCalled();
});
