import { describe, expect, it } from "vitest";
import { GuardedReplies } from "./guarded-replies.js";

const written = () => ({ outcome: { status: "accepted" as const }, written: true });

describe("guarded helper replies", () => {
  it.each([
    ["passed agent-input:s", "accepted"],
    ["refused amble agent-input:s", "amble"],
    ["refused focus agent-input:s", "focus"],
  ])("reads %s", async (line, result) => {
    const replies = new GuardedReplies();
    const pending = replies.run("agent-input:s", written);
    expect(replies.read(line)).toBe(true);
    expect(await pending).toBe(result);
  });

  it("fails when the helper says nothing or ends", async () => {
    expect(await new GuardedReplies(1).run("s", written)).toBe("failed");
    const replies = new GuardedReplies();
    const pending = replies.run("s", written);
    replies.failAll();
    expect(await pending).toBe("failed");
  });

  it("does not wait for an event that was never written", async () => {
    const replies = new GuardedReplies();
    const result = await replies.run("s", () => ({
      outcome: { status: "accepted" },
      written: false,
    }));
    expect(result).toBe("accepted");
  });
});
