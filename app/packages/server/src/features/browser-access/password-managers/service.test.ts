import { describe, expect, it } from "vitest";
import { PasswordManagerError, PasswordManagerService, type Exec } from "./service.js";

function fakeExec(
  handlers: Record<string, (args: string[], env?: Record<string, string>) => string>,
) {
  const calls: { file: string; args: string[] }[] = [];
  const exec: Exec = async (file, args, options) => {
    calls.push({ file, args });
    const handler = handlers[file];
    if (!handler) throw new Error("ENOENT");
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

  it("syncs after unlock and again before reporting that Bitwarden has no login", async () => {
    let synced = 0;
    const { exec, calls } = fakeExec({
      bw: (args) => {
        if (args[0] === "status") return JSON.stringify({ status: "locked" });
        if (args[0] === "unlock") return "tok\n";
        if (args[0] === "sync") {
          synced += 1;
          return "";
        }
        return JSON.stringify(
          synced < 2
            ? []
            : [
                {
                  name: "New",
                  login: { username: "u", password: "p", uris: [{ uri: "https://new.test/" }] },
                },
              ],
        );
      },
    });
    const service = new PasswordManagerService({ exec });
    await service.unlock("bitwarden", "master");
    expect(synced).toBe(1);
    await expect(
      service.fillLogin("bitwarden", "https://new.test", async () => {}),
    ).resolves.toEqual({ itemName: "New" });
    expect(calls.filter((call) => call.args[0] === "list")).toHaveLength(2);
  });

  it("reports a signed-out Bitwarden and says how to sign in", async () => {
    const { exec, calls } = fakeExec({
      bw: () => JSON.stringify({ status: "unauthenticated" }),
    });
    const service = new PasswordManagerService({ exec });
    expect(await service.status("bitwarden")).toMatchObject({ signedOut: true, unlocked: false });
    await expect(service.unlock("bitwarden", "master")).rejects.toMatchObject({
      code: "PASSWORD_MANAGER_SIGNED_OUT",
    });
    expect(calls.some((call) => call.args[0] === "unlock")).toBe(false);
  });

  it("locks Bitwarden itself, not only the remembered token", async () => {
    const locked: (string | undefined)[] = [];
    const { exec } = fakeExec({
      bw: (args, env) => {
        if (args[0] === "lock") locked.push(env?.BW_SESSION);
        return args[0] === "unlock" ? "tok\n" : "{}";
      },
    });
    const service = new PasswordManagerService({ exec });
    await service.lock("bitwarden");
    await service.unlock("bitwarden", "master");
    await service.lock();
    expect(locked).toEqual(["tok"]);
    expect((await service.status("bitwarden")).unlocked).toBe(false);
  });

  it("fills nothing when the person declines or locks while deciding", async () => {
    const { exec } = fakeExec({
      bw: (args) =>
        args[0] === "unlock"
          ? "tok\n"
          : JSON.stringify([
              {
                name: "Acme",
                login: { username: "u", password: "p", uris: [{ uri: "https://acme.test/" }] },
              },
            ]),
    });
    const service = new PasswordManagerService({ exec });
    await service.unlock("bitwarden", "master");
    const filled: unknown[] = [];
    const fill = async (credentials: unknown) => void filled.push(credentials);
    await expect(
      service.fillLogin("bitwarden", "https://acme.test", fill, async () => false),
    ).resolves.toEqual({ itemName: "Acme", declined: true });
    await expect(
      service.fillLogin("bitwarden", "https://acme.test", fill, async () => {
        await service.lock("bitwarden");
        return true;
      }),
    ).rejects.toMatchObject({ code: "PASSWORD_MANAGER_LOCKED" });
    expect(filled).toEqual([]);
  });
});
