import { describe, expect, it } from "vitest";
import { PasswordManagerError, PasswordManagerService, type Exec } from "./service.js";

function missingBinary(): Error {
  return Object.assign(new Error("spawn bw ENOENT"), { code: "ENOENT" });
}

/** A `bw` that is installed and takes `startMs` to answer, like a cold npm shim. */
function slowBitwarden(startMs: number) {
  const calls: string[][] = [];
  const state = { startMs, installed: true };
  const exec: Exec = async (file, args, options) => {
    if (file !== "bw" || !state.installed) throw missingBinary();
    calls.push(args);
    if (state.startMs >= options.timeoutMs) throw new Error("timeout");
    return { stdout: args[0] === "--version" ? "2026.10.1\n" : "tok\n", exitCode: 0 };
  };
  const versionChecks = () => calls.filter((args) => args[0] === "--version").length;
  return { exec, calls, state, versionChecks };
}

function fakeExec(
  handlers: Record<string, (args: string[], env?: Record<string, string>) => string>,
) {
  const calls: { file: string; args: string[] }[] = [];
  const exec: Exec = async (file, args, options) => {
    calls.push({ file, args });
    const handler = handlers[file];
    if (!handler) throw missingBinary();
    if (args[0] === "--version") return { stdout: "2.0.0\n", exitCode: 0 };
    return { stdout: handler(args, options.env), exitCode: 0 };
  };
  return { exec, calls };
}

describe("PasswordManagerService", () => {
  it("reports missing tools as not detected", async () => {
    const service = new PasswordManagerService({ exec: fakeExec({}).exec });
    const statuses = await service.detect();
    expect(statuses.map((s) => [s.id, s.detected])).toEqual([
      ["1password", false],
      ["bitwarden", false],
    ]);
  });

  it("requires unlock, keeps the master password off the command line and never returns credentials", async () => {
    let clock = 0;
    const { exec, calls } = fakeExec({
      bw: (args, env) => {
        if (args[0] === "unlock") return env?.AMBLE_BW_MASTER === "hunter2" ? "tok123\n" : "";
        return JSON.stringify([
          {
            name: "Other",
            login: { username: "x", password: "y", uris: [{ uri: "https://evil.test/" }] },
          },
          {
            name: "Example",
            login: {
              username: "me",
              password: "s3cret",
              uris: [{ uri: "https://example.com/signin" }],
            },
          },
        ]);
      },
    });
    const service = new PasswordManagerService({ exec, now: () => clock, sessionMs: 1000 });
    const filled: unknown[] = [];

    await expect(
      service.fillLogin("bitwarden", "https://example.com/login", async () => {}),
    ).rejects.toMatchObject({ code: "PASSWORD_MANAGER_LOCKED" });

    await service.unlock("bitwarden", "hunter2");
    const result = await service.fillLogin("bitwarden", "https://example.com/login", async (c) => {
      filled.push(c);
    });
    expect(result).toEqual({ itemName: "Example" });
    expect(filled).toEqual([{ username: "me", password: "s3cret" }]);
    expect(JSON.stringify(calls)).not.toContain("hunter2");
    expect(JSON.stringify(result)).not.toContain("s3cret");

    clock = 2000;
    await expect(
      service.fillLogin("bitwarden", "https://example.com", async () => {}),
    ).rejects.toMatchObject({ code: "PASSWORD_MANAGER_LOCKED" });
  });

  it("rejects non-http URLs and unknown managers before running anything", async () => {
    const { exec, calls } = fakeExec({ bw: () => "tok" });
    const service = new PasswordManagerService({ exec });
    await expect(
      service.fillLogin("bitwarden", "file:///etc/passwd", async () => {}),
    ).rejects.toBeInstanceOf(PasswordManagerError);
    await expect(service.status("lastpass" as never)).rejects.toMatchObject({
      code: "PASSWORD_MANAGER_UNKNOWN",
    });
    expect(calls).toHaveLength(0);
  });

  it("reads a 1Password login through the item commands", async () => {
    const { exec } = fakeExec({
      op: (args) => {
        if (args[0] === "signin") return "optoken\n";
        if (args[1] === "list") {
          return JSON.stringify([
            { id: "zzz", title: "Other", urls: [{ href: "https://acme.test.evil.com" }] },
            { id: "abc", title: "Acme", urls: [{ href: "https://acme.test/login" }] },
          ]);
        }
        return JSON.stringify([
          { id: "username", value: "u" },
          { id: "password", value: "p" },
        ]);
      },
    });
    const service = new PasswordManagerService({ exec });
    await service.unlock("1password");
    let got: unknown;
    const { itemName } = await service.fillLogin("1password", "https://acme.test", async (c) => {
      got = c;
    });
    expect(itemName).toBe("Acme");
    expect(got).toEqual({ username: "u", password: "p" });
  });
});

describe("PasswordManagerService detection", () => {
  it("detects an installed tool that is slow to start", async () => {
    const service = new PasswordManagerService({ exec: slowBitwarden(8_000).exec });
    expect(await service.status("bitwarden")).toEqual({
      id: "bitwarden",
      detected: true,
      unlocked: false,
      version: "2026.10.1",
    });
  });

  it("reports a tool that does not answer as found, not as missing", async () => {
    const service = new PasswordManagerService({ exec: slowBitwarden(60_000).exec });
    expect(await service.status("bitwarden")).toEqual({
      id: "bitwarden",
      detected: true,
      unlocked: false,
      notAnswering: true,
    });
  });

  it("reports a tool whose version check fails as found, not as missing", async () => {
    const service = new PasswordManagerService({
      exec: async () => ({ stdout: "", exitCode: 1 }),
    });
    expect(await service.status("bitwarden")).toMatchObject({
      detected: true,
      notAnswering: true,
    });
  });

  it("still unlocks when only the version check is not answering", async () => {
    const exec: Exec = async (_file, args) => {
      if (args[0] === "--version") throw new Error("timeout");
      return { stdout: "tok\n", exitCode: 0 };
    };
    const service = new PasswordManagerService({ exec });
    await service.unlock("bitwarden", "pw");
    expect(await service.status("bitwarden")).toMatchObject({ detected: true, unlocked: true });
  });

  it("remembers a successful check for a while, then looks again", async () => {
    let clock = 0;
    const tool = slowBitwarden(100);
    const service = new PasswordManagerService({ exec: tool.exec, now: () => clock });
    await service.status("bitwarden");
    clock = 60_000;
    await service.unlock("bitwarden", "pw");
    expect((await service.status("bitwarden")).detected).toBe(true);
    expect(tool.versionChecks()).toBe(1);

    tool.state.installed = false;
    clock = 11 * 60_000;
    expect((await service.status("bitwarden")).detected).toBe(false);
  });

  it("does not remember a missing or silent tool", async () => {
    const tool = slowBitwarden(60_000);
    tool.state.installed = false;
    const service = new PasswordManagerService({ exec: tool.exec });
    expect((await service.status("bitwarden")).detected).toBe(false);
    tool.state.installed = true;
    expect((await service.status("bitwarden")).notAnswering).toBe(true);
    tool.state.startMs = 100;
    expect(await service.status("bitwarden")).toMatchObject({ version: "2026.10.1" });
  });

  it("shares one running check between simultaneous requests", async () => {
    const tool = slowBitwarden(100);
    const service = new PasswordManagerService({ exec: tool.exec });
    await Promise.all([service.status("bitwarden"), service.status("bitwarden")]);
    expect(tool.versionChecks()).toBe(1);
  });

  it("runs nothing when a sign-in meets a locked manager", async () => {
    const tool = slowBitwarden(100);
    const service = new PasswordManagerService({ exec: tool.exec });
    await expect(
      service.fillLogin("bitwarden", "https://example.com", async () => {}),
    ).rejects.toMatchObject({ code: "PASSWORD_MANAGER_LOCKED" });
    expect(tool.calls).toHaveLength(0);
  });
});
