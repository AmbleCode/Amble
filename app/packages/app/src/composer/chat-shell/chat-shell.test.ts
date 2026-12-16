import { describe, expect, it } from "vitest";
import { parseShellCommandText } from "./parse";
import { dismissShellRun, readShellRun, startShellRun } from "./store";

describe("parseShellCommandText", () => {
  it.each([
    ["!git status", "git status"],
    ["  !ls -la  ", "ls -la"],
    ["!echo one\necho two", "echo one\necho two"],
  ])("reads %j as a command", (text, command) => {
    expect(parseShellCommandText(text)).toBe(command);
  });

  it.each(["!", "! wait", "!!", "!!!urgent", "hello !ls", "git status", "/btw !ls", ""])(
    "leaves %j as a message",
    (text) => {
      expect(parseShellCommandText(text)).toBeNull();
    },
  );
});

describe("startShellRun", () => {
  const result = (output: string) => ({
    output,
    exitCode: 0,
    truncated: false,
    timedOut: false,
    error: null,
  });
  const chat = { serverId: "host", agentId: "chat-1" };

  it("shows the command while it runs, then its output", async () => {
    let finish = (_: ReturnType<typeof result>) => {};
    const pending = startShellRun({
      ...chat,
      command: "ls",
      run: () => new Promise((resolve) => (finish = resolve)),
    });
    expect(readShellRun(chat.serverId, chat.agentId)).toMatchObject({
      command: "ls",
      result: null,
    });
    finish(result("a.txt"));
    await pending;
    expect(readShellRun(chat.serverId, chat.agentId)?.result?.output).toBe("a.txt");
  });

  it("shows why a command could not run", async () => {
    await startShellRun({
      ...chat,
      command: "ls",
      run: () => Promise.reject(new Error("Not allowed.")),
    });
    expect(readShellRun(chat.serverId, chat.agentId)?.result?.error).toBe("Not allowed.");
  });

  it("does not let a slow command replace a newer one", async () => {
    let finishOld = (_: ReturnType<typeof result>) => {};
    const old = startShellRun({
      ...chat,
      command: "old",
      run: () => new Promise((resolve) => (finishOld = resolve)),
    });
    await startShellRun({ ...chat, command: "new", run: async () => result("new") });
    finishOld(result("old"));
    await old;
    expect(readShellRun(chat.serverId, chat.agentId)?.command).toBe("new");
  });

  it("does not bring back a dismissed card, and keeps chats apart", async () => {
    let finish = (_: ReturnType<typeof result>) => {};
    const pending = startShellRun({
      ...chat,
      command: "ls",
      run: () => new Promise((resolve) => (finish = resolve)),
    });
    expect(readShellRun(chat.serverId, "chat-2")).toBeNull();
    dismissShellRun(chat.serverId, chat.agentId);
    finish(result("late"));
    await pending;
    expect(readShellRun(chat.serverId, chat.agentId)).toBeNull();
  });
});
