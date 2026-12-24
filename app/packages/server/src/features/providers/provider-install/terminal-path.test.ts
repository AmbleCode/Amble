import path from "node:path";
import { describe, expect, it } from "vitest";
import { managedToolPathEntries } from "./terminal-path.js";

const present = () => true;

describe("managedToolPathEntries", () => {
  it("returns the runtime and launcher directories for a managed install on win32", () => {
    const root = "C:\\Users\\a\\.amble\\provider-tools";
    expect(
      managedToolPathEntries({
        managedDestination: root,
        command: [`${root}\\opencode-Ab12Cd\\.amble\\runtime\\node.exe`],
        platform: "win32",
        exists: present,
      }),
    ).toEqual([
      `${root}\\opencode-Ab12Cd\\.amble\\runtime`,
      `${root}\\opencode-Ab12Cd\\.amble\\tools\\node_modules\\.bin`,
    ]);
  });

  it("uses runtime/bin on posix and accepts the native launcher command", () => {
    const root = "/home/a/.amble/provider-tools";
    expect(
      managedToolPathEntries({
        managedDestination: root,
        command: [
          `${root}/opencode-Ab12Cd/.amble/tools/node_modules/@opencode/cli/bin/opencode.exe`,
        ],
        platform: "linux",
        exists: present,
      }),
    ).toEqual([
      `${root}/opencode-Ab12Cd/.amble/runtime/bin`,
      `${root}/opencode-Ab12Cd/.amble/tools/node_modules/.bin`,
    ]);
  });

  it("skips directories that do not exist", () => {
    const root = "/h/provider-tools";
    const entries = managedToolPathEntries({
      managedDestination: root,
      command: [`${root}/opencode-Ab12Cd/.amble/runtime/bin/node`],
      platform: "linux",
      exists: (directory) => directory.endsWith("runtime/bin"),
    });
    expect(entries).toEqual([`${root}/opencode-Ab12Cd/.amble/runtime/bin`]);
  });

  it("returns nothing when the managed runtime is absent from disk or not configured", () => {
    const root = "/h/provider-tools";
    expect(
      managedToolPathEntries({
        managedDestination: root,
        command: [`${root}/opencode-Ab12Cd/.amble/runtime/bin/node`],
        platform: "linux",
        exists: () => false,
      }),
    ).toEqual([]);
    expect(
      managedToolPathEntries({ managedDestination: root, command: undefined, platform: "linux" }),
    ).toEqual([]);
    expect(
      managedToolPathEntries({ managedDestination: root, command: [], platform: "linux" }),
    ).toEqual([]);
  });

  it.each([null, "opencode", [42], { command: ["/managed/node"] }])(
    "ignores malformed configured commands: %j",
    (command) => {
      expect(
        managedToolPathEntries({
          managedDestination: "/h/provider-tools",
          command,
          platform: "linux",
          exists: present,
        }),
      ).toEqual([]);
    },
  );

  it.each([
    ["a system command", ["/usr/bin/opencode"]],
    ["a relative command", ["opencode"]],
    ["another provider's root", ["/h/provider-tools/claude-Ab12Cd/.amble/runtime/bin/node"]],
    ["a root name that is too short", ["/h/provider-tools/opencode-ab/.amble/runtime/bin/node"]],
    ["a path escaping through ..", ["/h/provider-tools/../outside/node"]],
    ["the destination itself", ["/h/provider-tools"]],
    ["a command with too many parts", ["/h/provider-tools/opencode-Ab12Cd/a", "/b", "/c"]],
    [
      "a script outside its managed root",
      ["/h/provider-tools/opencode-Ab12Cd/.amble/runtime/bin/node", "/outside/script.js"],
    ],
    [
      "a script in a different install",
      [
        "/h/provider-tools/opencode-Ab12Cd/.amble/runtime/bin/node",
        "/h/provider-tools/opencode-Ef34Gh/script.js",
      ],
    ],
  ])("does not add directories for %s", (_name, command) => {
    expect(
      managedToolPathEntries({
        managedDestination: "/h/provider-tools",
        command,
        platform: "linux",
        exists: present,
      }),
    ).toEqual([]);
  });

  describe("a home behind a symlink (Fedora Atomic /home -> /var/home, linked macOS home)", () => {
    const configured = "/home/a/.amble/provider-tools";
    const real = "/var/home/a/.amble/provider-tools";
    const resolveRealPath = (candidate: string) =>
      candidate.startsWith("/home/") ? `/var${candidate}` : candidate;
    const launcher = `${real}/opencode-Ab12Cd/.amble/tools/node_modules/@opencode/cli/bin/opencode.exe`;

    it("accepts the installer's real command path against the configured destination", () => {
      expect(
        managedToolPathEntries({
          managedDestination: configured,
          command: [launcher],
          platform: "linux",
          exists: present,
          resolveRealPath,
        }),
      ).toEqual([
        `${real}/opencode-Ab12Cd/.amble/runtime/bin`,
        `${real}/opencode-Ab12Cd/.amble/tools/node_modules/.bin`,
      ]);
    });

    it("accepts the mixed command of a script launcher (configured runtime, real script)", () => {
      expect(
        managedToolPathEntries({
          managedDestination: configured,
          command: [`${configured}/opencode-Ab12Cd/.amble/runtime/bin/node`, launcher],
          platform: "darwin",
          exists: present,
          resolveRealPath,
        }),
      ).toHaveLength(2);
    });

    it("still rejects a command outside the destination once real paths are compared", () => {
      expect(
        managedToolPathEntries({
          managedDestination: configured,
          command: ["/var/home/a/elsewhere/opencode-Ab12Cd/.amble/runtime/bin/node"],
          platform: "linux",
          exists: present,
          resolveRealPath,
        }),
      ).toEqual([]);
    });

    it("adds nothing when a path cannot be resolved", () => {
      expect(
        managedToolPathEntries({
          managedDestination: configured,
          command: [launcher],
          platform: "linux",
          exists: present,
          resolveRealPath: () => {
            throw Object.assign(new Error("gone"), { code: "ENOENT" });
          },
        }),
      ).toEqual([]);
    });

    it("never consults the filesystem for Windows paths", () => {
      let calls = 0;
      expect(
        managedToolPathEntries({
          managedDestination: "C:\\Users\\a\\.amble\\provider-tools",
          command: [
            "C:\\Users\\a\\AppData\\Roaming\\Amble Foundation\\provider-tools\\opencode-Ab12Cd\\x.exe",
          ],
          platform: "win32",
          exists: present,
          resolveRealPath: (candidate) => {
            calls += 1;
            return candidate;
          },
        }),
      ).toEqual([]);
      expect(calls).toBe(0);
    });
  });

  it("defaults to the host platform", () => {
    const root = path.join(path.parse(process.cwd()).root, "h", "provider-tools");
    const entries = managedToolPathEntries({
      managedDestination: root,
      command: [path.join(root, "opencode-Ab12Cd", ".amble", "runtime", "node")],
      exists: present,
    });
    expect(entries[0]).toBe(
      path.join(
        root,
        "opencode-Ab12Cd",
        ".amble",
        "runtime",
        ...(process.platform === "win32" ? [] : ["bin"]),
      ),
    );
  });
});
