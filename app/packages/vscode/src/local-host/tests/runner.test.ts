import { describe, expect, it, vi } from "vitest";
import * as childProcess from "node:child_process";
import { join, resolve } from "node:path";
import {
  MAX_OUTPUT_BYTES,
  assertConfiguredExecutable,
  editorNodeRuntime,
  planCliLaunch,
  resolveCliExecutable,
  runCliProcess,
  type FileProbe,
} from "../runner";
import { CLI_ALIASES, CLI_PACKAGE } from "../cli";
import { LocalHostError } from "../errors";

vi.mock("node:child_process", { spy: true });

/** Separator-independent comparison, so these assertions mean the same on every host. */
function normalize(path: string): string {
  return path.replaceAll("\\", "/");
}

function probeFor(paths: readonly string[]): FileProbe {
  const set = new Set(paths.map(normalize));
  return (path) => set.has(normalize(path));
}

describe("installed CLI resolution", () => {
  it("prefers the current alias name over the retained ones", () => {
    const directories = ["/usr/local/bin"];
    const probe = probeFor(
      directories
        .map((directory) => join(directory, "amble"))
        .concat([join(directories[0], "amble-foundation"), join(directories[0], "paseo")]),
    );
    expect(resolveCliExecutable({ probe, pathDirectories: directories, platform: "linux" })).toBe(
      join("/usr/local/bin", "amble"),
    );
  });

  it("still finds the amble-foundation executable an earlier release installed", () => {
    const probe = probeFor([join("/usr/bin", "amble-foundation")]);
    expect(resolveCliExecutable({ probe, pathDirectories: ["/usr/bin"], platform: "linux" })).toBe(
      join("/usr/bin", "amble-foundation"),
    );
  });

  it("falls back to a retained alias name when the current one is absent", () => {
    const probe = probeFor([join("/usr/bin", "amble-foundation"), join("/usr/bin", "paseo")]);
    expect(resolveCliExecutable({ probe, pathDirectories: ["/usr/bin"], platform: "linux" })).toBe(
      join("/usr/bin", "amble-foundation"),
    );
    expect(
      resolveCliExecutable({
        probe: probeFor([join("/usr/bin", "amble")]),
        pathDirectories: ["/usr/bin"],
        platform: "linux",
      }),
    ).toBe(join("/usr/bin", "amble"));
  });

  it("searches the platform's launcher extensions", () => {
    const windowsDir = "C:\\npm";
    expect(
      resolveCliExecutable({
        probe: probeFor([join(windowsDir, "amble.cmd")]),
        pathDirectories: [windowsDir],
        platform: "win32",
      }),
    ).toBe(join(windowsDir, "amble.cmd"));
    expect(
      resolveCliExecutable({
        probe: probeFor([join("/opt", "amble")]),
        pathDirectories: ["/opt"],
        platform: "linux",
      }),
    ).toBe(join("/opt", "amble"));
  });

  it("reports absence as null instead of throwing, so the caller gives one message", () => {
    expect(
      resolveCliExecutable({
        probe: probeFor([]),
        pathDirectories: ["/usr/bin"],
        platform: "linux",
      }),
    ).toBeNull();
  });

  it("survives a probe that throws, without retrying into a loop", () => {
    let calls = 0;
    const result = resolveCliExecutable({
      probe: () => {
        calls += 1;
        throw new Error("EACCES on a private directory");
      },
      pathDirectories: ["/private"],
      platform: "linux",
    });
    expect(result).toBeNull();
    expect(calls).toBe(CLI_ALIASES.length);
  });

  it("normalises a configured executable to one absolute path", () => {
    expect(assertConfiguredExecutable("  /opt/amble/cli.js  ")).toBe(resolve("/opt/amble/cli.js"));
    expect(assertConfiguredExecutable(" C:\\opt\\amble\\cli.js ")).toBe(
      resolve("C:\\opt\\amble\\cli.js"),
    );
    for (const value of ["", "   ", null, undefined, 3]) {
      expect(() => assertConfiguredExecutable(value)).toThrow(LocalHostError);
    }
  });
});

describe("argv-only launch planning", () => {
  const runtime = { executable: "/editor/code", env: { ELECTRON_RUN_AS_NODE: "1" } };

  it("runs a posix alias directly, with no shell indirection", () => {
    const plan = planCliLaunch(join("/usr/local/bin", "amble"), {
      runtime,
      platform: "linux",
    });
    expect(plan).toEqual({ executable: join("/usr/local/bin", "amble"), argv: [], env: {} });
  });

  it("runs a windows exe alias directly", () => {
    const alias = "C:\\npm\\amble.exe";
    expect(planCliLaunch(alias, { runtime, platform: "win32" })).toEqual({
      executable: alias,
      argv: [],
      env: {},
    });
  });

  /**
   * The real Windows global npm install: the shim sits directly in the prefix and
   * the package sits in `<prefix>/node_modules`, with no `lib` and no `bin`
   * between them. A `dirname(dirname(shim))` search misses this layout entirely,
   * so it gets its own regression.
   */
  it("resolves the global windows npm layout beside the shim's own directory", () => {
    const prefix = "C:\\Users\\person\\AppData\\Roaming\\npm";
    const shim = join(prefix, "amble.cmd");
    const entry = join(prefix, "node_modules", CLI_PACKAGE, "bin", "amble");
    expect(planCliLaunch(shim, { runtime, platform: "win32", probe: probeFor([entry]) })).toEqual({
      executable: "/editor/code",
      argv: [entry],
      env: { ELECTRON_RUN_AS_NODE: "1" },
    });
  });

  it("also resolves a separated bin/lib layout", () => {
    const prefix = "C:\\Program Files\\nodejs";
    const shim = join(prefix, "bin", "amble.cmd");
    const entry = join(prefix, "lib", "node_modules", CLI_PACKAGE, "bin", "amble");
    expect(planCliLaunch(shim, { runtime, platform: "win32", probe: probeFor([entry]) })).toEqual({
      executable: "/editor/code",
      argv: [entry],
      env: { ELECTRON_RUN_AS_NODE: "1" },
    });
  });

  it("never launches through cmd.exe or powershell", () => {
    const prefix = "C:\\Users\\person\\AppData\\Roaming\\npm";
    const plan = planCliLaunch(join(prefix, "amble.cmd"), {
      runtime,
      platform: "win32",
      probe: probeFor([join(prefix, "node_modules", CLI_PACKAGE, "bin", "amble")]),
    });
    expect(plan?.executable.toLowerCase()).not.toContain("cmd.exe");
    expect(plan?.executable.toLowerCase()).not.toContain("powershell");
    expect(plan?.argv.join(" ").toLowerCase()).not.toContain(".cmd");
  });

  it("fails closed when a windows shim has no discoverable script entry", () => {
    expect(
      planCliLaunch("C:\\Users\\person\\.local\\bin\\amble-foundation.cmd", {
        runtime,
        platform: "win32",
        probe: probeFor([]),
      }),
    ).toBeNull();
  });

  it("uses the editor binary as a node runtime rather than writing anything", () => {
    expect(editorNodeRuntime("/Applications/Code Helper.app/Code")).toEqual({
      executable: "/Applications/Code Helper.app/Code",
      env: { ELECTRON_RUN_AS_NODE: "1" },
    });
  });
});

describe("process port bounds", () => {
  it("rejects a windows shim it cannot plan, without spawning anything", async () => {
    const platform = Object.getOwnPropertyDescriptor(process, "platform")!;
    const spawn = vi.mocked(childProcess.spawn);
    spawn.mockClear();
    Object.defineProperty(process, "platform", { configurable: true, value: "win32" });
    try {
      await expect(
        runCliProcess({
          verb: "status",
          executable: "C:\\nowhere\\amble.cmd",
          argv: ["daemon", "--json", "status", "--home", "/h"],
          home: "/h",
          timeoutMs: 1_000,
          env: { PATH: "/usr/bin" },
        }),
      ).rejects.toMatchObject({ code: "AMBLE_LOCAL_HOST_CLI_MISSING" });
      expect(spawn).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(process, "platform", platform);
    }
  });

  it("caps captured output per stream and stops only its own child", async () => {
    // `node -e` writing past the cap is the same shape as a substituted CLI that
    // floods stdout. The child handle this process created is the only thing that
    // can be signalled, because nothing else is reachable from here.
    const result = await runCliProcess({
      verb: "status",
      executable: process.execPath,
      argv: [
        "-e",
        "const chunk='x'.repeat(64*1024);for(let i=0;i<64;i++)process.stdout.write(chunk);",
      ],
      home: "/h",
      timeoutMs: 20_000,
      env: { PATH: process.env.PATH ?? "" },
    });
    expect(result.outputExceeded).toBe(true);
    expect(result.stdout.length).toBeLessThanOrEqual(MAX_OUTPUT_BYTES);
    expect(result.timedOut).toBe(false);
  });

  it("returns a normal result for ordinary output", async () => {
    const result = await runCliProcess({
      verb: "status",
      executable: process.execPath,
      argv: ["-e", "process.stdout.write(JSON.stringify({localDaemon:'stopped'}))"],
      home: "/h",
      timeoutMs: 20_000,
      env: { PATH: process.env.PATH ?? "" },
    });
    expect(result.exitCode).toBe(0);
    expect(result.outputExceeded).toBe(false);
    expect(result.timedOut).toBe(false);
    expect(JSON.parse(result.stdout)).toEqual({ localDaemon: "stopped" });
  });
});
