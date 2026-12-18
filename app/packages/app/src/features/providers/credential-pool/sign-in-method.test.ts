import { describe, expect, it } from "vitest";
import { backStep, signInStep } from "./sign-in-method";

describe("sign-in method", () => {
  it("asks how to sign in when the computer has the agent's CLI sign-in", () => {
    expect(signInStep("claude", ["claude"])).toBe("claude-method");
    expect(signInStep("codex", ["claude", "codex"])).toBe("codex-method");
  });

  it("goes straight to the code on a computer without it", () => {
    expect(signInStep("claude", [])).toBe("claude");
    expect(signInStep("codex", ["claude"])).toBe("codex");
    expect(signInStep("codex")).toBe("codex");
  });

  it("goes back from a code step to the question that led there", () => {
    expect(backStep("claude", ["claude"])).toBe("claude-method");
    expect(backStep("codex", ["claude"])).toBe("choose");
    expect(backStep("claude-method", ["claude"])).toBe("choose");
    expect(backStep("key", ["claude"])).toBe("choose");
  });
});
