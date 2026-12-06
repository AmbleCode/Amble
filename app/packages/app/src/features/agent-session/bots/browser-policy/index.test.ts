import { describe, expect, it } from "vitest";
import { BOT_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/bot-creation";
import { usesBuiltInBrowserOnly } from "./index";

const descriptor = JSON.stringify({
  version: 1,
  dotId: "bot-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  name: "Test Bot",
  instructions: "Do the thing.",
  createdAt: 1,
});

describe("usesBuiltInBrowserOnly", () => {
  it("is true for a Bot agent", () => {
    expect(usesBuiltInBrowserOnly({ labels: { [BOT_AGENT_DESCRIPTOR_LABEL]: descriptor } })).toBe(
      true,
    );
  });
  it("is false for an ordinary agent, a missing agent and a malformed label", () => {
    expect(usesBuiltInBrowserOnly({ labels: {} })).toBe(false);
    expect(usesBuiltInBrowserOnly(undefined)).toBe(false);
    expect(usesBuiltInBrowserOnly({ labels: { [BOT_AGENT_DESCRIPTOR_LABEL]: "not json" } })).toBe(
      false,
    );
  });
});
