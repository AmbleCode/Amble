import { describe, expect, it } from "vitest";
import { appendFallbackPathEntries } from "../../../terminal/path-fallback.js";
import { installedDestinationOf, managedTerminalToolPathEntries } from "./terminal-path-roots.js";

const present = () => true;

// The layout seen on the clean Windows VM: the desktop installer wrote under the
// app's user-data directory while the daemon home is a different directory.
const APPDATA_ROOT = "C:\\Users\\AmbleTester\\AppData\\Roaming\\Amble Foundation\\provider-tools";
const VM_HOME = "C:\\Users\\AmbleTester\\.amble";
const VM_COMMAND = `${APPDATA_ROOT}\\opencode-tSQBqp\\.amble\\tools\\node_modules\\@opencode\\cli\\bin\\opencode.exe`;

describe("managedTerminalToolPathEntries", () => {
  it("finds the installed tools when the install root differs from the daemon home (Windows VM)", () => {
    const entries = managedTerminalToolPathEntries({
      ambleHome: VM_HOME,
      command: [VM_COMMAND],
      platform: "win32",
      exists: present,
    });
    expect(entries).toEqual([
      `${APPDATA_ROOT}\\opencode-tSQBqp\\.amble\\runtime`,
      `${APPDATA_ROOT}\\opencode-tSQBqp\\.amble\\tools\\node_modules\\.bin`,
    ]);

    const terminalEnv = appendFallbackPathEntries(
      { Path: "C:\\WINDOWS\\system32;C:\\WINDOWS" },
      entries,
      "win32",
    );
    expect(terminalEnv.Path).toBe(`C:\\WINDOWS\\system32;C:\\WINDOWS;${entries.join(";")}`);
  });

  it("covers the other platforms' user-data layouts", () => {
    for (const [platform, home, root] of [
      [
        "darwin",
        "/Users/a/.amble",
        "/Users/a/Library/Application Support/Amble Foundation/provider-tools",
      ],
      ["linux", "/home/a/.amble", "/home/a/.config/Amble Foundation/provider-tools"],
    ] as const) {
      expect(
        managedTerminalToolPathEntries({
          ambleHome: home,
          command: [`${root}/opencode-Ab12Cd/.amble/tools/node_modules/@opencode/cli/bin/opencode`],
          platform,
          exists: present,
        }),
      ).toEqual([
        `${root}/opencode-Ab12Cd/.amble/runtime/bin`,
        `${root}/opencode-Ab12Cd/.amble/tools/node_modules/.bin`,
      ]);
    }
  });

  it("keeps the home-based install working and adds each directory once", () => {
    const root = "/home/a/.amble/provider-tools";
    expect(
      managedTerminalToolPathEntries({
        ambleHome: "/home/a/.amble",
        command: [`${root}/opencode-Ab12Cd/.amble/runtime/bin/node`],
        platform: "linux",
        exists: present,
      }),
    ).toEqual([
      `${root}/opencode-Ab12Cd/.amble/runtime/bin`,
      `${root}/opencode-Ab12Cd/.amble/tools/node_modules/.bin`,
    ]);
  });

  it("only returns directories that exist", () => {
    expect(
      managedTerminalToolPathEntries({
        ambleHome: VM_HOME,
        command: [VM_COMMAND],
        platform: "win32",
        exists: (directory) => directory.endsWith("\\.bin"),
      }),
    ).toEqual([`${APPDATA_ROOT}\\opencode-tSQBqp\\.amble\\tools\\node_modules\\.bin`]);
  });

  it("keeps a user's PATH ahead of the managed directories", () => {
    const entries = managedTerminalToolPathEntries({
      ambleHome: VM_HOME,
      command: [VM_COMMAND],
      platform: "win32",
      exists: present,
    });
    const env = appendFallbackPathEntries(
      { PATH: "C:\\Program Files\\nodejs;C:\\Windows" },
      entries,
      "win32",
    );
    expect(env.PATH?.split(";").slice(0, 2)).toEqual(["C:\\Program Files\\nodejs", "C:\\Windows"]);
  });

  it.each([
    ["a system command", ["/usr/bin/opencode"]],
    ["a relative command", ["opencode"]],
    ["a provider-tools lookalike without a managed root", ["/x/provider-tools/other/bin/node"]],
    ["a short root name", ["/x/provider-tools/opencode-ab/.amble/runtime/bin/node"]],
    ["a path escaping through ..", ["/x/provider-tools/opencode-Ab12Cd/../../outside/node"]],
    [
      "a script outside its install root",
      ["/x/provider-tools/opencode-Ab12Cd/.amble/runtime/bin/node", "/outside/script.js"],
    ],
  ])("adds nothing for %s", (_name, command) => {
    expect(
      managedTerminalToolPathEntries({
        ambleHome: "/home/a/.amble",
        command,
        platform: "linux",
        exists: present,
      }),
    ).toEqual([]);
  });

  it("adds nothing when no OpenCode command is configured", () => {
    for (const command of [undefined, null, [], "opencode"]) {
      expect(
        managedTerminalToolPathEntries({
          ambleHome: VM_HOME,
          command,
          platform: "win32",
          exists: present,
        }),
      ).toEqual([]);
    }
  });
});

describe("installedDestinationOf", () => {
  it("returns the provider-tools directory containing the install root", () => {
    expect(installedDestinationOf([VM_COMMAND], "win32")).toBe(APPDATA_ROOT);
    expect(
      installedDestinationOf(["/u/provider-tools/opencode-Ab12Cd/.amble/x/node"], "linux"),
    ).toBe("/u/provider-tools");
  });

  it("ignores case in provider-tools only on Windows", () => {
    expect(
      installedDestinationOf(["C:\\U\\Provider-Tools\\opencode-Ab12Cd\\x\\node.exe"], "win32"),
    ).toBe("C:\\U\\Provider-Tools");
    expect(
      installedDestinationOf(["/u/Provider-Tools/opencode-Ab12Cd/x/node"], "linux"),
    ).toBeUndefined();
  });
});
