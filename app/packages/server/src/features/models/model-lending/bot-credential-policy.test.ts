import { expect, it } from "vitest";
import { botChatProfileQualified } from "./bot-credential-policy.js";

it("qualifies general chat only for a Claude-derived profile, subscription or API key", () => {
  expect(botChatProfileQualified("claude")).toBe(false);
  expect(
    botChatProfileQualified("claude-2", {
      cliAccountSource: "claude",
      derivedFromProviderId: "claude",
    }),
  ).toBe(true);
  expect(
    botChatProfileQualified("claude-api", {
      derivedFromProviderId: "claude",
      directKeySource: "anthropic",
    }),
  ).toBe(true);
  expect(botChatProfileQualified("deepseek", { directKeySource: "deepseek" })).toBe(false);
});
