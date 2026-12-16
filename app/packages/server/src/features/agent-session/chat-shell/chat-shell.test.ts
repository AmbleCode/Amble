import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SessionAuthorization,
  effectiveToggles,
  OWNER_PERMISSIONS,
} from "../../../server/authorization/index.js";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import { encodePowerShell, runShellCommand, shellCommand } from "./run.js";
import { ChatShellSession, type ChatShellSessionOptions } from "./session.js";

const request = (command = "git status"): SessionInboundMessage => ({
  type: "agent.shell.run.request",
  requestId: "r1",
  agentId: "a1",
  command,
});

function harness(overrides: Partial<ChatShellSessionOptions> = {}) {
  const sent: SessionOutboundMessage[] = [];
  const run = vi.fn(async () => ({ output: "ok", exitCode: 0, truncated: false, timedOut: false }));
  const session = new ChatShellSession({
    allowed: () => true,
    resolveFolder: async () => "/project",
    emitForSource: (message) => sent.push(message),
    run,
    ...overrides,
  });
  return { session, sent, run };
}

const payload = (message: SessionOutboundMessage | undefined) =>
  message?.type === "agent.shell.run.response" ? message.payload : undefined;

describe("who may run a command from the chat box", () => {
  // The same check session.ts wires into `allowed`.
  const mayRun = (auth: SessionAuthorization) =>
    auth.allowsInbound({ type: "create_terminal_request" });
  const device = (...toggles: string[]) =>
    new SessionAuthorization([], false, undefined, () => effectiveToggles(toggles));

  it.each([
    ["no toggles", []],
    ["read chats", ["chats.read"]],
    ["read and send chats", ["chats.read", "chats.send"]],
    ["read and write files", ["files.read", "files.write"]],
    ["everything but the terminal", ["chats.read", "chats.send", "files.read", "files.write"]],
  ])("refuses a device with %s", (_name, toggles) => {
    const auth = device(...toggles);
    expect(auth.allowsInbound(request())).toBe(false);
    expect(mayRun(auth)).toBe(false);
  });

  it("allows a device with the terminal, and the owner", () => {
    expect(device("terminal").allowsInbound(request())).toBe(true);
    expect(new SessionAuthorization([...OWNER_PERMISSIONS]).allowsInbound(request())).toBe(true);
  });

  it("refuses a connection that can only read", () => {
    expect(new SessionAuthorization(["workspace.read"]).allowsInbound(request())).toBe(false);
  });

  it("stops as soon as the owner turns the terminal off", () => {
    let toggles = effectiveToggles(["terminal"]);
    const auth = new SessionAuthorization([], false, undefined, () => toggles);
    expect(mayRun(auth)).toBe(true);
    toggles = effectiveToggles(["chats.read", "chats.send"]);
    expect(mayRun(auth)).toBe(false);
  });
});

describe("ChatShellSession", () => {
  it("runs in the chat's folder, taken from the host", async () => {
    const { session, sent, run } = harness();
    await session.dispatch(request());
    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({ command: "git status", cwd: "/project" }),
    );
    expect(payload(sent[0])).toMatchObject({ output: "ok", exitCode: 0, error: null });
  });

  it("runs nothing without terminal access", async () => {
    const { session, sent, run } = harness({ allowed: () => false });
    await session.dispatch(request());
    expect(run).not.toHaveBeenCalled();
    expect(payload(sent[0])?.error).toMatch(/can't run commands/);
  });

  it("runs nothing when access is withdrawn while the folder is read", async () => {
    let allowed = true;
    const { session, run } = harness({
      allowed: () => allowed,
      resolveFolder: async () => {
        allowed = false;
        return "/project";
      },
    });
    await session.dispatch(request());
    expect(run).not.toHaveBeenCalled();
  });

  it("returns no output when access is withdrawn while the command runs", async () => {
    let allowed = true;
    const { session, sent } = harness({
      allowed: () => allowed,
      run: async () => {
        allowed = false;
        return { output: "secret", exitCode: 0, truncated: false, timedOut: false };
      },
    });
    await session.dispatch(request());
    expect(payload(sent[0])?.output).toBe("");
  });

  it("runs nothing for a chat that does not exist", async () => {
    const { session, run } = harness({ resolveFolder: async () => null });
    await session.dispatch(request());
    expect(run).not.toHaveBeenCalled();
  });

  it("limits how many commands one connection runs at once", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const run = vi.fn(async () => {
      await gate;
      return { output: "", exitCode: 0, truncated: false, timedOut: false };
    });
    const { session, sent } = harness({ run });
    const all = Array.from({ length: 6 }, () => session.dispatch(request()));
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(4));
    release();
    await Promise.all(all);
    expect(sent.filter((m) => payload(m)?.error === "Too many commands are running.")).toHaveLength(
      2,
    );
  });

  it("cancels what is running when the connection goes away", async () => {
    let signal: AbortSignal | undefined;
    let release = () => {};
    const { session } = harness({
      run: (options) =>
        new Promise((resolve) => {
          signal = options.signal;
          release = () =>
            resolve({ output: "", exitCode: null, truncated: false, timedOut: false });
        }),
    });
    const pending = session.dispatch(request());
    await vi.waitFor(() => expect(signal).toBeDefined());
    session.dispose();
    expect(signal?.aborted).toBe(true);
    release();
    await pending;
  });

  it("ignores other messages, including chat messages that start with !", () => {
    const { session, run } = harness();
    const message = {
      type: "send_agent_message_request",
      requestId: "r2",
      agentId: "a1",
      text: "!rm -rf .",
    } as SessionInboundMessage;
    expect(session.dispatch(message)).toBeUndefined();
    expect(run).not.toHaveBeenCalled();
  });
});

describe("runShellCommand", () => {
  const folders: string[] = [];
  afterEach(() => {
    for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
  });
  const folder = () => {
    const made = mkdtempSync(path.join(tmpdir(), "amble-chat-shell-"));
    folders.push(made);
    return made;
  };
  const win = process.platform === "win32";

  it("returns the output and a zero exit code", async () => {
    const result = await runShellCommand({ command: "echo hello", cwd: folder() });
    expect(result.output).toContain("hello");
    expect(result).toMatchObject({ exitCode: 0, timedOut: false, truncated: false });
  }, 30_000);

  it("returns a failing exit code", async () => {
    const result = await runShellCommand({ command: "exit 3", cwd: folder() });
    expect(result.exitCode).toBe(3);
  }, 30_000);

  it("runs in the given folder", async () => {
    const cwd = folder();
    const result = await runShellCommand({ command: win ? "(Get-Location).Path" : "pwd", cwd });
    expect(result.output).toContain(path.basename(cwd));
  }, 30_000);

  it("keeps only the end of long output", async () => {
    const result = await runShellCommand({
      command: win ? "'a' * 500; 'the end'" : "printf 'a%.0s' $(seq 500); echo; echo 'the end'",
      cwd: folder(),
      maxOutputChars: 100,
    });
    expect(result.truncated).toBe(true);
    expect(result.output.length).toBeLessThanOrEqual(100);
    expect(result.output).toContain("the end");
  }, 30_000);

  it("ends a command that runs too long", async () => {
    const result = await runShellCommand({
      command: win ? "Start-Sleep -Seconds 60" : "sleep 60",
      cwd: folder(),
      timeoutMs: 800,
    });
    expect(result).toMatchObject({ timedOut: true, exitCode: null });
  }, 30_000);

  it("passes quotes to PowerShell untouched", () => {
    const script = Buffer.from(encodePowerShell(`echo "a 'b'"`), "base64").toString("utf16le");
    expect(script).toContain(`echo "a 'b'"`);
  });

  it("hands the command to a POSIX shell as one argument", async () => {
    expect((await shellCommand({}, "git status; ls", "linux")).args).toEqual([
      "-c",
      "git status; ls",
    ]);
  });
});
