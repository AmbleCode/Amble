import { describe, expect, it } from "vitest";
import {
  CLI_ALIASES,
  CLI_PACKAGE,
  REMOVED_LAUNCH_FLAGS,
  assertLocalHome,
  assertSupportedArgv,
  buildChildEnv,
  daemonStartArgs,
  daemonStatusArgs,
  daemonStopArgs,
  failedInvocationError,
  parseErrorEnvelope,
  parseJsonPayload,
  parseStartPayload,
  parseStatusPayload,
  parseStopPayload,
  timeoutMsFor,
} from "../cli";
import { LocalHostError } from "../errors";

const context = {
  home: "/home/person/.amble",
  executionMachineId: "machine-a",
  startedByExtension: false,
};

function statusPayload(overrides: Record<string, unknown> = {}) {
  return {
    home: context.home,
    pid: 4242,
    startedAt: "2026-10-06T00:00:00.000Z",
    listen: "pipe://C:\\\\.\\pipe\\amble-4242",
    serverId: "server-1",
    hostname: "machine-a",
    configuredListen: "127.0.0.1:6767",
    localDaemon: "running",
    desktopManaged: false,
    logPath: "/home/person/.amble/daemon.log",
    connectedDaemon: "reachable",
    ...overrides,
  };
}

describe("the installed CLI daemon contract", () => {
  it("names the published package and its executable aliases", () => {
    expect(CLI_PACKAGE).toBe("@amblecode/cli");
    expect(CLI_ALIASES[0]).toBe("lyre");
    expect(CLI_ALIASES).toContain("amble-foundation");
    expect(CLI_ALIASES).toContain("lyre-foundation");
    expect(CLI_ALIASES).toContain("paseo");
  });

  it("uses the daemon verbs, because bare top-level stop interrupts an agent", () => {
    expect(daemonStartArgs(context.home).argv.slice(0, 3)).toEqual(["daemon", "--json", "start"]);
    expect(daemonStopArgs(context.home).argv.slice(0, 3)).toEqual(["daemon", "--json", "stop"]);
    expect(daemonStatusArgs(context.home).argv.slice(0, 3)).toEqual(["daemon", "--json", "status"]);
  });

  it("requests JSON on the daemon parent, the shape start has no option for", () => {
    // `daemon start` declares only --home and --timeout. optsWithGlobals()
    // carries the parent's --json down, which is the one form that works for
    // every verb across CLI versions.
    expect(daemonStartArgs(context.home).argv).not.toContain("--host");
    expect(daemonStartArgs(context.home).argv.indexOf("--json")).toBe(1);
  });

  it("passes one explicit home and a readiness deadline", () => {
    const argv = daemonStartArgs(context.home).argv;
    expect(argv.filter((argument) => argument === "--home")).toEqual(["--home"]);
    expect(argv[argv.indexOf("--home") + 1]).toBe(context.home);
    expect(argv).toEqual(["daemon", "--json", "start", "--home", context.home, "--timeout", "600"]);
  });

  it("honours an explicit readiness deadline and rejects an impossible one", () => {
    expect(daemonStartArgs(context.home, 30).argv).toContain("30");
    expect(() => daemonStartArgs(context.home, 0)).toThrow(LocalHostError);
    expect(() => daemonStartArgs(context.home, -1)).toThrow(LocalHostError);
    expect(() => daemonStartArgs(context.home, Number.NaN)).toThrow(LocalHostError);
  });

  it("never emits a flag the CLI removed from daemon start", () => {
    const built = [
      daemonStartArgs(context.home).argv,
      daemonStatusArgs(context.home).argv,
      daemonStopArgs(context.home).argv,
      daemonStopArgs(context.home, { force: true }).argv,
    ];
    for (const argv of built) {
      for (const removed of REMOVED_LAUNCH_FLAGS) expect(argv).not.toContain(removed);
    }
  });

  it("keeps forced cleanup an explicit request", () => {
    expect(daemonStopArgs(context.home).argv).not.toContain("--force");
    expect(daemonStopArgs(context.home, { force: false }).argv).not.toContain("--force");
    expect(daemonStopArgs(context.home, { force: true }).argv).toContain("--force");
  });

  it("sets a hard deadline above the CLI's own timeout so the CLI reports first", () => {
    const start = daemonStartArgs(context.home, 30);
    expect(timeoutMsFor("start", start)).toBeGreaterThan(30_000);
    expect(timeoutMsFor("status", daemonStatusArgs(context.home))).toBeGreaterThan(0);
    expect(timeoutMsFor("stop", daemonStopArgs(context.home))).toBeGreaterThan(15_000);
  });

  it("rejects argv that would select a host, a second home or an agent stop", () => {
    expect(() =>
      assertSupportedArgv(["daemon", "--json", "status", "--host", "h", "--home", "/h"]),
    ).toThrow(LocalHostError);
    expect(() =>
      assertSupportedArgv(["daemon", "--json", "start", "--home", "/a", "--home", "/b"]),
    ).toThrow(LocalHostError);
    expect(() =>
      assertSupportedArgv(["daemon", "--json", "start", "--listen", "1", "--home", "/a"]),
    ).toThrow(LocalHostError);
    expect(() => assertSupportedArgv(["daemon", "--json", "--relay", "--home", "/a"])).toThrow(
      LocalHostError,
    );
    expect(() => assertSupportedArgv(["status", "--json", "--home", "/a"])).toThrow(LocalHostError);
    expect(() => assertSupportedArgv(["daemon", "stop", "--home", "/a"])).toThrow(LocalHostError);
    expect(assertSupportedArgv(["daemon", "--json", "start", "--home", "/a"])).toBeTruthy();
  });
});

describe("explicit home selection", () => {
  it("accepts absolute posix and windows homes", () => {
    expect(assertLocalHome("/home/person/.amble")).toBe("/home/person/.amble");
    expect(assertLocalHome("C:\\Users\\person\\.amble")).toBe("C:\\Users\\person\\.amble");
  });

  it("refuses a relative, empty or traversing home", () => {
    for (const home of ["", "   ", "~/.amble", "relative/home", "/a/../b", "/a/./b", 7]) {
      expect(() => assertLocalHome(home)).toThrow(LocalHostError);
    }
  });

  it("never lets an ambient home or host redirect the daemon", () => {
    const env = buildChildEnv(
      {
        PATH: "/usr/bin",
        AMBLE_HOME: "/ambient/lyre",
        PASEO_HOME: "/ambient/paseo",
        AMBLE_HOST: "tcp://someone-else:6767",
        PASEO_HOST: "tcp://someone-else:6767",
      },
      "/selected/home",
    );
    expect(env.AMBLE_HOME).toBe("/selected/home");
    expect(env.PASEO_HOME).toBeUndefined();
    expect(env.AMBLE_HOST).toBeUndefined();
    expect(env.PASEO_HOST).toBeUndefined();
    expect(env.PATH).toBe("/usr/bin");
  });

  it("inherits an allowlist, not this extension host's whole environment", () => {
    const env = buildChildEnv(
      {
        PATH: "/usr/bin",
        HOME: "/home/person",
        OPENAI_API_KEY: "sk-provider-secret",
        ANTHROPIC_API_KEY: "sk-ant-secret",
        NPM_TOKEN: "npm_abcdefghijklmnopqrstuvwxyz0123456789",
        HTTPS_PROXY: "http://user:pass@proxy.internal:3128",
        VSCODE_IPC_HOOK_CLI: "\\\\.\\pipe\\vscode-ipc-secret",
        ELECTRON_RUN_AS_NODE: "1",
        NODE_DEBUG: "*",
      },
      "/selected/home",
    );
    expect(env.PATH).toBe("/usr/bin");
    expect(env.HOME).toBe("/home/person");
    expect(env.OPENAI_API_KEY).toBeUndefined();
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(env.NPM_TOKEN).toBeUndefined();
    expect(env.HTTPS_PROXY).toBeUndefined();
    expect(env.VSCODE_IPC_HOOK_CLI).toBeUndefined();
    expect(env.ELECTRON_RUN_AS_NODE).toBeUndefined();
    expect(env.NODE_DEBUG).toBeUndefined();
    expect(env.AMBLE_HOME).toBe("/selected/home");
    expect(Object.keys(buildChildEnv({ PATH: "/usr/bin" }, "/h")).sort()).toEqual([
      "AMBLE_HOME",
      "PATH",
    ]);
  });

  it("does not impersonate the desktop host's daemon management", () => {
    const env = buildChildEnv(
      { PASEO_DESKTOP_MANAGED: "1", AMBLE_DESKTOP_MANAGED: "1", NODE_OPTIONS: "--inspect=9229" },
      "/selected/home",
    );
    expect(env.PASEO_DESKTOP_MANAGED).toBeUndefined();
    expect(env.AMBLE_DESKTOP_MANAGED).toBeUndefined();
    expect(env.NODE_OPTIONS).toBeUndefined();
  });
});

describe("CLI payload reading", () => {
  it("projects a running status without exposing unknown fields", () => {
    const status = parseStatusPayload(statusPayload(), context);
    expect(status).toEqual({
      home: context.home,
      executionMachineId: "machine-a",
      daemon: "running",
      pid: 4242,
      listen: "pipe://C:\\\\.\\pipe\\amble-4242",
      serverId: "server-1",
      desktopManaged: false,
      configuredListen: "127.0.0.1:6767",
      logPath: "/home/person/.amble/daemon.log",
      reachability: "reachable",
      startedByExtension: false,
    });
  });

  it("reports a stopped or not-ready home truthfully", () => {
    expect(
      parseStatusPayload(
        statusPayload({ localDaemon: "stopped", pid: null, listen: null }),
        context,
      ).daemon,
    ).toBe("stopped");
    expect(parseStatusPayload(statusPayload({ localDaemon: "not_ready" }), context).daemon).toBe(
      "not_ready",
    );
    expect(
      parseStatusPayload(statusPayload({ connectedDaemon: "auth_failed" }), context).reachability,
    ).toBe("auth_failed");
    expect(
      parseStatusPayload(statusPayload({ connectedDaemon: "surprise" }), context).reachability,
    ).toBe("unknown");
  });

  it("refuses a payload that is not this contract", () => {
    for (const payload of [null, {}, [], { localDaemon: "vibes" }, "started"]) {
      expect(() => parseStatusPayload(payload, context)).toThrow(LocalHostError);
    }
    expect(() => parseStatusPayload(statusPayload(), context)).not.toThrow();
  });

  it("reads start and stop actions, and refuses invented ones", () => {
    expect(parseStartPayload({ action: "started", pid: 1, listen: "pipe://x" })).toEqual({
      action: "started",
      pid: 1,
      listen: "pipe://x",
    });
    expect(parseStartPayload({ action: "already_running", pid: 2, listen: null })).toEqual({
      action: "already_running",
      pid: 2,
      listen: null,
    });
    expect(() => parseStartPayload({ action: "restarted" })).toThrow(LocalHostError);
    expect(
      parseStopPayload({ action: "stopped", pid: 3, forced: true, usedLifecycleRpc: true }),
    ).toEqual({ action: "stopped", pid: 3, forced: true });
    expect(parseStopPayload({ action: "not_running", pid: null, forced: false })).toEqual({
      action: "not_running",
      pid: null,
      forced: false,
    });
    expect(() => parseStopPayload({ action: "killed" })).toThrow(LocalHostError);
  });

  it("rejects output that is not JSON instead of guessing", () => {
    expect(() => parseJsonPayload("", "status")).toThrow(LocalHostError);
    expect(() => parseJsonPayload("Error: boom", "status")).toThrow(LocalHostError);
    expect(parseJsonPayload('{"a":1}', "status")).toEqual({ a: 1 });
  });
});

describe("CLI failure reporting", () => {
  it("keeps the bare diagnostic code and discards the CLI's text", () => {
    const failure = failedInvocationError(
      {
        exitCode: 1,
        stdout: "",
        stderr: JSON.stringify({
          error: {
            code: "DAEMON_NOT_RUNNING",
            message: "supervisor PID 7 in /home/person/secret-project failed",
          },
        }),
        timedOut: false,
        outputExceeded: false,
      },
      "stop",
    );
    expect(failure.code).toBe("AMBLE_LOCAL_HOST_CLI_FAILED");
    expect(failure.details.cliCode).toBe("DAEMON_NOT_RUNNING");
    expect(failure.message).not.toContain("secret-project");
    expect(failure.message).not.toContain("PID");
  });

  it("never promotes an arbitrary message into a diagnostic code", () => {
    expect(parseErrorEnvelope("Error: not json")).toBeNull();
    expect(parseErrorEnvelope(JSON.stringify({ error: { message: "hi" } }))).toEqual({
      code: undefined,
    });
    expect(parseErrorEnvelope(JSON.stringify({ error: { code: "not a code" } }))?.code).toBe(
      "not a code",
    );
    const failure = failedInvocationError(
      {
        exitCode: 1,
        stdout: "",
        stderr: "  DAEMON_REPLACED  ",
        timedOut: false,
        outputExceeded: false,
      },
      "start",
    );
    expect(failure.details.cliCode).toBe("DAEMON_REPLACED");
  });

  it("reports a deadline as a timeout, not a generic failure", () => {
    const failure = failedInvocationError(
      { exitCode: null, stdout: "", stderr: "", timedOut: true, outputExceeded: false },
      "start",
    );
    expect(failure.code).toBe("AMBLE_LOCAL_HOST_CLI_TIMEOUT");
  });

  it("reports an over-long output as its own diagnostic, ahead of any exit code", () => {
    const failure = failedInvocationError(
      {
        exitCode: null,
        stdout: "x".repeat(64),
        stderr: "",
        timedOut: false,
        outputExceeded: true,
      },
      "status",
    );
    expect(failure.code).toBe("AMBLE_LOCAL_HOST_CLI_OUTPUT_EXCEEDED");
    expect(failure.details.cliCode).toBeUndefined();
    expect(failure.message).not.toContain("x");
  });

  it("prefers the timeout over the output cap when both happened", () => {
    const failure = failedInvocationError(
      { exitCode: null, stdout: "", stderr: "", timedOut: true, outputExceeded: true },
      "start",
    );
    expect(failure.code).toBe("AMBLE_LOCAL_HOST_CLI_TIMEOUT");
  });
});
