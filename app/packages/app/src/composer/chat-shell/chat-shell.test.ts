import { describe, expect, it } from "vitest";
import type { MessagePayload } from "../types";
import { offerShellCommand, readShellOffer, takeShellOffer } from "./offer";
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

describe("confirmation", () => {
  const payload = { text: "!important fix this" } as MessagePayload;

  it("holds a ! message instead of running it", () => {
    expect(offerShellCommand("host", "held", payload, false)).toBe(true);
    expect(readShellRun("host", "held")).toBeNull();
    expect(readShellOffer("host", "held")).toMatchObject({ command: "important fix this" });
  });

  it("does not hold an ordinary message", () => {
    expect(offerShellCommand("host", "plain", { ...payload, text: "fix this" }, false)).toBe(false);
    expect(readShellOffer("host", "plain")).toBeNull();
  });

  it("gives the held text to one choice only", () => {
    offerShellCommand("host", "once", payload, true);
    expect(takeShellOffer("host", "once", payload.text)).toEqual({
      command: "important fix this",
      payload,
      queue: true,
    });
    expect(takeShellOffer("host", "once", payload.text)).toBeNull();
  });

  it("gives nothing once the draft was edited", () => {
    offerShellCommand("host", "edited", payload, false);
    expect(takeShellOffer("host", "edited", "!rm -rf build")).toBeNull();
    expect(readShellOffer("host", "edited")).toBeNull();
  });
});
