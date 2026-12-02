// Copied from bendavid/paseo-collab bc58ca1bdd, test/timeline.test.ts and test/history.test.ts.
// MIT License, Copyright (c) 2026 Josh Bendavid.
// Modified for Amble: only the folding tests.
import { describe, expect, it } from "vitest";
import type { GuestItem, GuestTool } from "./workspace-share-guest.js";
import { applyItem, foldItems } from "./workspace-share-timeline.js";

const bash = (status: GuestTool["status"]): GuestTool => ({
  type: "tool",
  callId: "c1",
  name: "Bash",
  status,
  summary: "npm test",
  detail: { kind: "shell", command: "npm test" },
});

describe("guest timeline", () => {
  it("joins streamed assistant text and replaces a tool call's earlier state", () => {
    let items = applyItem([], { type: "user_message", text: "Fix it" });
    items = applyItem(items, { type: "assistant_message", text: "Look" });
    items = applyItem(items, { type: "assistant_message", text: "ing" });
    items = applyItem(items, bash("running"));
    items = applyItem(items, { type: "assistant_message", text: "Done" });
    items = applyItem(items, bash("completed"));

    expect(items).toEqual([
      { type: "user_message", text: "Fix it" },
      { type: "assistant_message", text: "Looking" },
      bash("completed"),
      { type: "assistant_message", text: "Done" },
    ]);
  });

  it("joins a reply or tool call that a page boundary split", () => {
    const tool = (status: "running" | "completed"): GuestItem => ({
      type: "tool",
      callId: "c1",
      name: "Bash",
      status,
      summary: "npm test",
      detail: { kind: "shell", command: "npm test" },
    });
    expect(
      foldItems([
        { type: "user_message", text: "go" },
        { type: "assistant_message", text: "Work" },
        { type: "assistant_message", text: "ing" },
        tool("running"),
        { type: "reasoning", text: "a" },
        tool("completed"),
      ]),
    ).toEqual([
      { type: "user_message", text: "go" },
      { type: "assistant_message", text: "Working" },
      tool("completed"),
      { type: "reasoning", text: "a" },
    ]);
  });
});
