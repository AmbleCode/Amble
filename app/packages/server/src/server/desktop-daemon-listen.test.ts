import { describe, expect, test } from "vitest";
import { desktopDaemonListen } from "./desktop-daemon-listen.js";

describe("fresh desktop daemon endpoints", () => {
  test.each([
    ["linux", "/home/amble/.amble"],
    ["darwin", "/Users/amble/.amble"],
  ] as const)("keeps the %s socket inside its home", (platform, home) => {
    expect(desktopDaemonListen(home, platform)).toBe(`${home}/daemon.sock`);
    expect(desktopDaemonListen(`${home}-other`, platform)).not.toBe(
      desktopDaemonListen(home, platform),
    );
  });

  test("Windows pipe is bounded, stable and scoped to the normalized home", () => {
    const home = "C:\\Users\\Amble\\.amble";
    const pipe = desktopDaemonListen(home, "win32");
    expect(pipe).toMatch(/^\\\\\.\\pipe\\amble-desktop-[a-f0-9]{32}$/);
    expect(desktopDaemonListen("c:/users/amble/.amble", "win32")).toBe(pipe);
    expect(desktopDaemonListen(`${home}\\`, "win32")).toBe(pipe);
    expect(desktopDaemonListen(`${home}-other`, "win32")).not.toBe(pipe);
    expect(desktopDaemonListen(`C:\\${"long-directory\\".repeat(30)}home`, "win32").length).toBe(
      pipe.length,
    );
  });

  test.each(["linux", "darwin", "win32"] as const)(
    "rejects a relative %s home instead of using process cwd",
    (platform) => expect(() => desktopDaemonListen("relative-home", platform)).toThrow("absolute"),
  );

  test.each(["linux", "darwin"] as const)(
    "bounds %s socket bytes without a shared temporary-directory fallback",
    (platform) => {
      expect(() => desktopDaemonListen(`/${"é".repeat(50)}`, platform)).toThrow("too long");
      expect(desktopDaemonListen(`/${"a".repeat(90)}`, platform)).toHaveLength(103);
    },
  );
});
