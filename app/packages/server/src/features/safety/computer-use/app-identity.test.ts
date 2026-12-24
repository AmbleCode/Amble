import { describe, expect, it } from "vitest";
import {
  isHelperDesktopAppName,
  isOwnedDesktopAppName,
  normalizeDesktopAppName,
  parseRunningDesktopApps,
  readOcuText,
  resolveDesktopAppTarget,
  resolveOwnedDesktopIdentity,
  type OwnedDesktopIdentity,
  type RunningDesktopApp,
} from "./app-identity.js";

const owned: OwnedDesktopIdentity = {
  names: new Set(["amble", "open-computer-use"]),
  pids: new Set([16636]),
};

function app(
  name: string,
  pid: number,
  windowTitle: string | null = `${name} window`,
): RunningDesktopApp {
  return { name, pid, windowTitle };
}

describe("running application inventory", () => {
  it("reads the pinned helper's list format", () => {
    const text = [
      "Amble -- Amble [running, pid=16636, window=Retake: 20% tip test]",
      "firefox -- firefox [running, pid=25236, window=package.json — Mozilla Firefox]",
    ].join("\n");
    expect(parseRunningDesktopApps(text)).toEqual([
      { name: "Amble", pid: 16636, windowTitle: "Retake: 20% tip test" },
      { name: "firefox", pid: 25236, windowTitle: "package.json — Mozilla Firefox" },
    ]);
  });

  it("treats the helper's empty note as no apps", () => {
    expect(
      parseRunningDesktopApps("No running top-level apps are visible to this Windows runtime."),
    ).toEqual([]);
  });

  it("refuses an inventory line it cannot read instead of guessing", () => {
    expect(parseRunningDesktopApps("something new the helper prints")).toBeNull();
    expect(parseRunningDesktopApps("Name -- Name [running, pid=0, window=x]")).toBeNull();
  });

  it("reads text results only, and never an error result", () => {
    expect(readOcuText({ content: [{ type: "text", text: "one" }, { type: "image" }] })).toBe(
      "one",
    );
    expect(readOcuText({ content: [{ type: "text", text: "boom" }], isError: true })).toBeNull();
    expect(readOcuText({ content: [] })).toBeNull();
  });
});

describe("approved app identity", () => {
  it("resolves the approved process, not a window title", () => {
    const target = resolveDesktopAppTarget({
      requested: "firefox",
      running: [app("Amble", 16636, "notes about firefox"), app("firefox", 25236)],
      owned,
    });
    expect(target).toEqual({
      ok: true,
      name: "firefox",
      pid: 25236,
      windowTitle: "firefox window",
    });
  });

  it("refuses a name that only matches a window title", () => {
    const target = resolveDesktopAppTarget({
      requested: "Calendar",
      running: [app("Amble", 16636, "Calendar — Amble")],
      owned,
    });
    expect(target).toEqual({ ok: false, reason: "title_only" });
  });

  it("mirrors the helper's substring title matching when it refuses", () => {
    expect(
      resolveDesktopAppTarget({
        requested: "Calendar",
        running: [app("Amble", 16636, "Team Calendar")],
        owned,
      }),
    ).toEqual({ ok: false, reason: "title_only" });
  });

  it("refuses Amble by process name even when it is allowlisted", () => {
    expect(
      resolveDesktopAppTarget({ requested: "Amble", running: [app("Amble", 16636)], owned }),
    ).toEqual({ ok: false, reason: "owned_by_amble" });
  });

  it("refuses a protected pid even when the process uses another name", () => {
    expect(
      resolveDesktopAppTarget({ requested: "electron", running: [app("electron", 16636)], owned }),
    ).toEqual({ ok: false, reason: "owned_by_amble" });
  });

  it("refuses a shared name when one process is Amble's", () => {
    expect(
      resolveDesktopAppTarget({
        requested: "Amble",
        running: [app("Amble", 900), app("Amble", 16636)],
        owned,
      }),
    ).toEqual({ ok: false, reason: "owned_by_amble" });
  });

  it("matches a process with or without .exe", () => {
    expect(
      resolveDesktopAppTarget({
        requested: "notepad.exe",
        running: [app("Notepad", 48172)],
        owned,
      }),
    ).toMatchObject({ ok: true, name: "Notepad", pid: 48172 });
  });

  it("pins the first instance that has a window when several share a name", () => {
    expect(
      resolveDesktopAppTarget({
        requested: "Notepad",
        running: [app("Notepad", 1, null), app("Notepad", 2)],
        owned,
      }),
    ).toMatchObject({ ok: true, pid: 2 });
  });

  it("refuses a name that is not running", () => {
    expect(
      resolveDesktopAppTarget({ requested: "Notepad", running: [app("Amble", 16636)], owned }),
    ).toEqual({ ok: false, reason: "not_running" });
  });
});

describe("Amble's own identities", () => {
  it("normalizes names without case, spacing or .exe", () => {
    expect(normalizeDesktopAppName("  Amble   Helper.EXE ")).toBe("amble helper");
  });

  it("recognizes the product names without environment help", () => {
    expect(isOwnedDesktopAppName("amble", owned)).toBe(true);
    expect(isOwnedDesktopAppName("open-computer-use.exe", owned)).toBe(true);
    expect(isOwnedDesktopAppName("notepad", owned)).toBe(false);
  });

  it("takes the desktop pid and executable from the launch environment", () => {
    const identity = resolveOwnedDesktopIdentity(
      { AMBLE_DESKTOP_PID: "4242", AMBLE_DESKTOP_EXE: "C:\\apps\\Amble\\Amble.exe" },
      99,
    );
    expect(identity.pids.has(4242)).toBe(true);
    expect(identity.pids.has(99)).toBe(true);
    expect(identity.names.has("amble")).toBe(true);
  });

  it("ignores a malformed desktop pid", () => {
    const identity = resolveOwnedDesktopIdentity({ AMBLE_DESKTOP_PID: "not-a-pid" }, 99);
    expect(identity.pids).toEqual(new Set([99]));
  });
});

describe("Amble control resolution", () => {
  const running = [app("Amble", 16636), app("open-computer-use", 777), app("Notepad", 100)];

  it("still refuses Amble unless the owner allowed it", () => {
    expect(resolveDesktopAppTarget({ requested: "Amble", running, owned })).toEqual({
      ok: false,
      reason: "owned_by_amble",
    });
    expect(
      resolveDesktopAppTarget({ requested: "Amble", running, owned, allowAmble: false }),
    ).toEqual({ ok: false, reason: "owned_by_amble" });
  });

  it("resolves Amble to its pid once the owner allowed it", () => {
    expect(
      resolveDesktopAppTarget({ requested: "Amble", running, owned, allowAmble: true }),
    ).toEqual({
      ok: true,
      name: "Amble",
      pid: 16636,
      windowTitle: "Amble window",
    });
  });

  it("never resolves the helper, even when Amble control is on", () => {
    expect(
      resolveDesktopAppTarget({
        requested: "open-computer-use",
        running,
        owned,
        allowAmble: true,
      }),
    ).toEqual({ ok: false, reason: "owned_by_amble" });
    expect(isHelperDesktopAppName("Open-Computer-Use.exe")).toBe(true);
    expect(isHelperDesktopAppName("Amble")).toBe(false);
  });

  it("refuses the helper even when it shares a process name with an allowed target", () => {
    const shared = [app("open-computer-use", 1), app("open-computer-use", 2)];
    expect(
      resolveDesktopAppTarget({
        requested: "open-computer-use",
        running: shared,
        owned,
        allowAmble: true,
      }),
    ).toEqual({ ok: false, reason: "owned_by_amble" });
  });
});
