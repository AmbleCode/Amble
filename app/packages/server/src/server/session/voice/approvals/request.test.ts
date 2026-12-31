import { describe, expect, test } from "vitest";

import type { AgentPermissionRequest } from "../../../agent/agent-sdk-types.js";
import { describeVoiceRequest, matchVoiceAnswer, spokenCommand } from "./request.js";

function tool(patch: Partial<AgentPermissionRequest> = {}): AgentPermissionRequest {
  return {
    id: "r1",
    provider: "claude",
    name: "Bash",
    kind: "tool",
    input: { command: "git push" },
    ...patch,
  };
}

function question(labels = ["Staging", "Production"], text = "Deploy where?") {
  return tool({
    name: "AskUserQuestion",
    kind: "question",
    input: {
      questions: [
        { question: text, header: "Target", options: labels.map((label) => ({ label })) },
      ],
    },
  });
}

const allowing = (request: AgentPermissionRequest) =>
  describeVoiceRequest([request], { allowByVoice: true });

describe("what voice may answer", () => {
  test("offers one plain allow for a short command, and none while Allow by voice is off", () => {
    expect(allowing(tool())).toMatchObject({
      allow: { behavior: "allow" },
      deny: { behavior: "deny" },
      spoken: expect.stringContaining("to run: git push. To allow it once"),
    });
    const off = describeVoiceRequest([tool()], { allowByVoice: false });
    expect(off?.allow).toBeNull();
    expect(off?.spoken).toContain("you can only refuse");
    expect(off?.spoken).not.toMatch(/\b(iphone|phone)\b/i);
    expect(describeVoiceRequest([question()], { allowByVoice: true })?.spoken).not.toMatch(
      /\bphone\b/i,
    );
  });

  test("reads punctuation and capitals, which speech would otherwise drop", () => {
    expect(spokenCommand("rm -R ./a_b && x")).toBe(
      "rm dash capital R dot slash a underscore b ampersand ampersand x",
    );
  });

  test.each([
    ["a dangerous command", { input: { command: "rm -rf build" } }],
    ["a flagged command", { metadata: { dangerousCommand: { rules: [], floor: false } } }],
    ["a long command", { input: { command: `echo ${"a".repeat(130)}` } }],
    ["two lines", { input: { command: "git status\ngit push" } }],
    ["hidden characters", { input: { command: "git push \u202egnp" } }],
    ["a secret", { input: { command: "login --token abc" } }],
    ["a widened sandbox", { input: { command: "ls", dangerouslyDisableSandbox: true } }],
    ["a file edit", { name: "Edit", input: { file_path: "a.ts" } }],
    ["a shared chat", { metadata: { workspaceShare: true } }],
    ["the approval phrase inside", { input: { command: "say amble allow once" } }],
  ])("only refuses %s", (_name, patch) => {
    const described = allowing(tool(patch as Partial<AgentPermissionRequest>));
    expect(described?.allow).toBeNull();
    expect(described?.deny).toEqual({ behavior: "deny" });
  });

  test("leaves several requests, plans and other providers to the screen", () => {
    expect(describeVoiceRequest([tool(), tool({ id: "r2" })], { allowByVoice: true })).toBeNull();
    expect(describeVoiceRequest([], { allowByVoice: true })).toBeNull();
    expect(allowing(tool({ kind: "plan" }))).toBeNull();
    expect(allowing(tool({ provider: "acp-custom" }))).toBeNull();
    expect(allowing(tool({ actions: [{ id: "x", label: "Deny", behavior: "deny" }] }))).toBeNull();
  });

  test("names OpenCode's one-time answers, never always", () => {
    const described = allowing(
      tool({
        provider: "opencode",
        actions: [
          { id: "once", label: "Once", behavior: "allow" },
          { id: "always", label: "Always", behavior: "allow" },
          { id: "reject", label: "Reject", behavior: "deny" },
        ],
      }),
    );
    expect(described?.allow).toEqual({ behavior: "allow", selectedActionId: "once" });
    expect(described?.deny).toEqual({ behavior: "deny", selectedActionId: "reject" });
  });

  test("answers a question by option, and not one worded like a permission", () => {
    expect(allowing(question())?.options[1]).toMatchObject({
      response: { behavior: "allow", updatedInput: { answers: { Target: "Production" } } },
    });
    expect(allowing(question(["Accept", "Decline"]))).toBeNull();
    expect(allowing(question(["Yes", "No"], "Allow the app tool call?"))).toBeNull();
  });
});

describe("matching an utterance", () => {
  const command = allowing(tool())!;
  const asked = allowing(question())!;

  test.each(["Amble, allow once.", "amble approve once"])("allows on %s", (text) => {
    expect(matchVoiceAnswer(text, command)).toEqual({ kind: "allow" });
  });

  test.each(["Deny", "Amble, deny it!"])("denies on %s", (text) => {
    expect(matchVoiceAnswer(text, command)).toEqual({ kind: "deny" });
  });

  test.each([
    "allow once",
    "allow",
    "yes",
    "amble allow",
    "amble allow always",
    "amble, do not allow once",
    "to allow it once, say amble allow once",
    "ample allow once",
    "amble allow once please",
  ])("does nothing on %s", (text) => {
    expect(matchVoiceAnswer(text, command)).toBeNull();
  });

  test("needs Amble before an option, by number or exact label", () => {
    expect(matchVoiceAnswer("Amble, production", asked)).toEqual({ kind: "option", index: 1 });
    expect(matchVoiceAnswer("amble option one", asked)).toEqual({ kind: "option", index: 0 });
    expect(matchVoiceAnswer("production", asked)).toBeNull();
    expect(matchVoiceAnswer("amble option three", asked)).toBeNull();
    const same = allowing(question(["Go", "go."]))!;
    expect(matchVoiceAnswer("amble go", same)).toBeNull();
  });
});
