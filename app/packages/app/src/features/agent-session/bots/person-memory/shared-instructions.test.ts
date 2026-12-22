import { describe, expect, it, vi } from "vitest";
import { withEveryBotInstructions } from "./shared-instructions";

vi.mock("../host-capabilities", () => ({ requestBotsKnowledge: vi.fn() }));

const fact = {
  id: "every-bot-instructions",
  text: "Answer in French.",
  enabled: true,
  revision: "1",
  source: "owner" as const,
};

describe("instructions for every Bot", () => {
  it("adds them to the Bot's context", async () => {
    const request = async () => ({ type: "person-facts" as const, facts: [fact], limit: 40 });
    await expect(withEveryBotInstructions("s", "Specialist: A", request)).resolves.toBe(
      "Specialist: A\n\nInstructions the owner gives every Bot:\n\nAnswer in French.",
    );
  });

  it("leaves the context when the computer refuses", async () => {
    const request = async () => {
      throw new Error("BOT_KNOWLEDGE_DENIED");
    };
    await expect(withEveryBotInstructions("s", "Specialist: A", request)).resolves.toBe(
      "Specialist: A",
    );
  });
});
