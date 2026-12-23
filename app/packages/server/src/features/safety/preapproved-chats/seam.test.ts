import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import type { AgentPermissionRequest } from "../../../server/agent/agent-sdk-types.js";
import { refuseWhilePreapprovedOnly } from "./seam.js";
import { createPreapprovedChats } from "./state.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function chats() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "preapproved-seam-"));
  dirs.push(dir);
  const state = createPreapprovedChats({ home: dir });
  state.enable("a");
  return state;
}
const request = (overrides: Partial<AgentPermissionRequest>): AgentPermissionRequest => ({
  id: "r",
  provider: "claude",
  name: "Bash",
  kind: "tool",
  ...overrides,
});

describe("refuseWhilePreapprovedOnly", () => {
  it("refuses a shell command, a tool call, a plan and a mode change, and lists each", () => {
    const state = chats();
    const command = refuseWhilePreapprovedOnly(state, "a", request({ input: { command: "rm x" } }));
    expect(command).toMatchObject({ kind: "refuse", response: { behavior: "deny" } });
    refuseWhilePreapprovedOnly(
      state,
      "a",
      request({ name: "mcp__mail__send", input: { to: "a@b.example" } }),
    );
    refuseWhilePreapprovedOnly(state, "a", request({ kind: "plan", title: "Ship it" }));
    refuseWhilePreapprovedOnly(state, "a", request({ kind: "mode", title: "Bypass permissions" }));
    expect(state.report("a").items.map((item) => item.kind)).toEqual([
      "command",
      "tool call",
      "plan",
      "mode change",
    ]);
    expect(state.report("a").items[1]?.target).toContain("mcp__mail__send");
  });

  it("leaves questions, Amble's own prompts and other chats alone", () => {
    const state = chats();
    expect(refuseWhilePreapprovedOnly(state, "a", request({ kind: "question" })).kind).toBe("none");
    expect(refuseWhilePreapprovedOnly(state, "a", request({ kind: "other" })).kind).toBe("none");
    expect(refuseWhilePreapprovedOnly(state, "b", request({})).kind).toBe("none");
    expect(state.report("a").total).toBe(0);
  });

  it("says what was skipped for the chat's timeline", () => {
    const state = chats();
    const decision = refuseWhilePreapprovedOnly(state, "a", request({ input: { command: "ls" } }));
    expect(decision.kind === "refuse" && decision.notice).toContain("command: ls");
  });
});
