import { describe, expect, it } from "vitest";
import { readLinuxScreenLocked } from "./linux-lock.js";

function loginctl(answers: Record<string, string>) {
  return (args: string[]) => Promise.resolve(answers[args.slice(0, 2).join(" ")] ?? "");
}

describe("readLinuxScreenLocked", () => {
  it("reads LockedHint of this session", async () => {
    const run = loginctl({ "show-session 3": "yes\n" });
    await expect(readLinuxScreenLocked(run, 1000, "3")).resolves.toBe(true);
  });

  it("finds the graphical session when the daemon has no session id", async () => {
    const run = loginctl({ "show-user 1000": "7\n", "show-session 7": "no\n" });
    await expect(readLinuxScreenLocked(run, 1000, undefined)).resolves.toBe(false);
  });

  it("reads as unlocked when logind cannot be asked", async () => {
    const run = () => Promise.reject(new Error("ENOENT"));
    await expect(readLinuxScreenLocked(run, 1000, "3")).resolves.toBe(false);
  });
});
