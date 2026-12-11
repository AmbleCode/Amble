import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { PasswordManagers } from "./source.js";
import { PasswordManagerService, type Exec } from "./service.js";

const yes = async () => true;
const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

function setup() {
  const home = mkdtempSync(path.join(tmpdir(), "amble-pm-"));
  homes.push(home);
  const exec: Exec = async (file, args) => {
    if (args[0] === "--version") return { stdout: "1.0.0\n", exitCode: 0 };
    if (file === "bw" && args[0] === "unlock") return { stdout: "tok\n", exitCode: 0 };
    return {
      stdout: JSON.stringify([
        {
          name: "Acme",
          login: { username: "u", password: "p", uris: [{ uri: "https://acme.test/" }] },
        },
      ]),
      exitCode: 0,
    };
  };
  const make = () => new PasswordManagers({ service: new PasswordManagerService({ exec }), home });
  return { home, make };
}

describe("PasswordManagers", () => {
  it("is on by default, offers nothing while locked, and fills after unlock", async () => {
    const { make } = setup();
    const managers = make();
    expect((await managers.list()).map((m) => [m.id, m.enabled, m.unlocked])).toEqual([
      ["1password", true, false],
      ["bitwarden", true, false],
    ]);
    const seen: unknown[] = [];
    expect(
      await managers.fillFor("https://acme.test", async (c) => (seen.push(c), true), yes),
    ).toBeNull();
    await managers.unlock("bitwarden", "master");
    expect(
      await managers.fillFor("https://acme.test", async (c) => (seen.push(c), true), yes),
    ).toEqual({
      manager: "bitwarden",
      filled: true,
    });
    expect(seen).toEqual([{ username: "u", password: "p" }]);
  });

  it("remembers a turned-off manager across restarts and refuses to unlock it", async () => {
    const { make } = setup();
    const first = make();
    await first.unlock("bitwarden", "master");
    await first.setEnabled("bitwarden", false);
    expect((await first.list()).find((m) => m.id === "bitwarden")).toMatchObject({
      enabled: false,
      unlocked: false,
    });
    const restarted = make();
    expect((await restarted.list()).find((m) => m.id === "bitwarden")?.enabled).toBe(false);
    await expect(restarted.unlock("bitwarden", "master")).rejects.toMatchObject({
      code: "PASSWORD_MANAGER_NOT_DETECTED",
    });
    expect(await restarted.fillFor("https://acme.test", async () => true, yes)).toBeNull();
  });
});
