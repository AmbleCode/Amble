import { describe, expect, it } from "vitest";
import { createLocalHostService, type LocalHostDependencies } from "../service";
import { LocalHostError } from "../errors";
import type { CliRequest, CliResult, LocalHostVerb } from "../cli";

const HOME = "/home/person/.amble";

interface Invocation {
  readonly verb: LocalHostVerb;
  readonly executable: string;
  readonly argv: readonly string[];
  readonly home: string;
  readonly timeoutMs: number;
  readonly env: NodeJS.ProcessEnv;
}

interface Harness {
  readonly service: ReturnType<typeof createLocalHostService>;
  readonly invocations: Invocation[];
}

function statusJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    home: HOME,
    pid: 4242,
    startedAt: "2026-10-06T00:00:00.000Z",
    listen: "pipe:///run/amble/4242",
    serverId: "server-1",
    hostname: "machine-a",
    configuredListen: "127.0.0.1:6767",
    localDaemon: "running",
    desktopManaged: false,
    logPath: `${HOME}/daemon.log`,
    connectedDaemon: "reachable",
    ...overrides,
  });
}

function payloadFor(verb: LocalHostVerb, overrides: Record<string, unknown> = {}): string {
  if (verb === "start")
    return JSON.stringify({
      action: "started",
      pid: 4242,
      listen: "pipe:///run/amble/4242",
      ...overrides,
    });
  if (verb === "stop")
    return JSON.stringify({
      action: "stopped",
      pid: 4242,
      forced: false,
      usedLifecycleRpc: true,
      ...overrides,
    });
  return statusJson(overrides);
}

function ok(stdout: string): CliResult {
  return { exitCode: 0, stdout, stderr: "", timedOut: false, outputExceeded: false };
}

function failed(code: string, message: string): CliResult {
  return {
    exitCode: 1,
    stdout: "",
    stderr: JSON.stringify({ error: { code, message } }),
    timedOut: false,
    outputExceeded: false,
  };
}

function harness(
  options: {
    trusted?: boolean;
    canRunDaemon?: boolean;
    executionMachineId?: string;
    executablePath?: string;
    resolveExecutable?: () => string | null;
    respond?: (invocation: Invocation) => CliResult | Promise<CliResult>;
  } = {},
): Harness {
  const invocations: Invocation[] = [];
  const dependencies: LocalHostDependencies = {
    environment: {
      executionMachineId: options.executionMachineId ?? "machine-a",
      canRunDaemon: options.canRunDaemon ?? true,
    },
    isWorkspaceTrusted: () => options.trusted ?? true,
    ...(options.executablePath ? { executablePath: options.executablePath } : {}),
    ...(options.resolveExecutable ? { resolveExecutable: options.resolveExecutable } : {}),
    baseEnv: { PATH: "/usr/bin", AMBLE_HOME: "/ambient/amble" },
    runCli: async (request: CliRequest): Promise<CliResult> => {
      invocations.push({
        verb: request.verb,
        executable: request.executable,
        argv: request.argv,
        home: request.home,
        timeoutMs: request.timeoutMs,
        env: request.env,
      });
      if (options.respond) return options.respond({ ...request });
      return {
        exitCode: 0,
        stdout: payloadFor(request.verb),
        stderr: "",
        timedOut: false,
        outputExceeded: false,
      };
    },
  };
  const service = createLocalHostService(dependencies);
  return { service, invocations };
}

describe("local host service boundaries", () => {
  it("starts nothing on construction or when merely created", async () => {
    const { service, invocations } = harness();
    await Promise.resolve();
    expect(invocations).toEqual([]);
    expect(service).toBeTruthy();
  });

  it("reuses a matching running daemon instead of starting a second one", async () => {
    const { service, invocations } = harness();
    const result = await service.start({ home: HOME });
    expect(result.kind).toBe("alreadyRunning");
    expect(result.status.daemon).toBe("running");
    expect(result.status.executionMachineId).toBe("machine-a");
    expect(invocations.map((invocation) => invocation.verb)).toEqual(["status"]);
    expect(result.status.startedByExtension).toBe(false);
  });

  it("starts a stopped home and then reports it", async () => {
    let statusCalls = 0;
    const { service, invocations } = harness({
      respond: (invocation) => {
        if (invocation.verb === "status" && ++statusCalls === 1) {
          return ok(statusJson({ localDaemon: "stopped", pid: null, listen: null }));
        }
        return ok(payloadFor(invocation.verb));
      },
    });
    const result = await service.start({ home: HOME });
    expect(invocations.map((invocation) => invocation.verb)).toEqual(["status", "start", "status"]);
    expect(result.kind).toBe("started");
    expect(result.status.startedByExtension).toBe(true);
  });

  it("names the selected home explicitly and drops the ambient one", async () => {
    const { service, invocations } = harness();
    await service.start({ home: HOME });
    for (const invocation of invocations) {
      expect(invocation.home).toBe(HOME);
      expect(invocation.argv[invocation.argv.indexOf("--home") + 1]).toBe(HOME);
      expect(invocation.env.AMBLE_HOME).toBe(HOME);
      expect(invocation.env.AMBLE_HOME).toBeUndefined();
    }
  });

  it("refuses a relative or traversing home without invoking the CLI", async () => {
    const { service, invocations } = harness();
    await expect(service.start({ home: "relative/home" })).rejects.toBeInstanceOf(LocalHostError);
    await expect(service.stop({ home: "/a/../b" })).rejects.toBeInstanceOf(LocalHostError);
    expect(invocations).toEqual([]);
  });

  it("reports status in an untrusted workspace but never starts or stops", async () => {
    const { service, invocations } = harness({ trusted: false });
    await expect(service.start({ home: HOME })).rejects.toMatchObject({
      code: "AMBLE_LOCAL_HOST_UNTRUSTED",
    });
    await expect(service.stop({ home: HOME })).rejects.toMatchObject({
      code: "AMBLE_LOCAL_HOST_UNTRUSTED",
    });
    const status = await service.status({ home: HOME });
    expect(status.daemon).toBe("running");
    expect(invocations.map((invocation) => invocation.verb)).toEqual(["status"]);
  });

  it("refuses every operation on a browser-only host", async () => {
    const { service, invocations } = harness({ canRunDaemon: false });
    await expect(service.status({ home: HOME })).rejects.toMatchObject({
      code: "AMBLE_LOCAL_HOST_UNSUPPORTED_HOST",
    });
    await expect(service.start({ home: HOME })).rejects.toMatchObject({
      code: "AMBLE_LOCAL_HOST_UNSUPPORTED_HOST",
    });
    expect(invocations).toEqual([]);
  });

  it("rejects a duplicate or racing start rather than queueing it", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolveGate) => {
      release = resolveGate;
    });
    const { service, invocations } = harness({
      respond: async (invocation) => {
        if (invocation.verb === "status" && invocations.length === 1) await gate;
        return ok(payloadFor(invocation.verb));
      },
    });
    const first = service.start({ home: HOME });
    const second = service.start({ home: HOME });
    await expect(second).rejects.toMatchObject({ code: "AMBLE_LOCAL_HOST_BUSY" });
    release();
    await expect(first).resolves.toMatchObject({ kind: "alreadyRunning" });
  });

  it("clears the in-flight guard after a failure so the next attempt is real", async () => {
    let attempt = 0;
    const { service } = harness({
      respond: () => {
        attempt += 1;
        if (attempt === 1) return failed("DAEMON_LOCKED", "busy");
        return ok(payloadFor("status"));
      },
    });
    await expect(service.status({ home: HOME })).rejects.toMatchObject({
      code: "AMBLE_LOCAL_HOST_CLI_FAILED",
      details: { cliCode: "DAEMON_LOCKED" },
    });
    await expect(service.status({ home: HOME })).resolves.toMatchObject({ daemon: "running" });
    expect(attempt).toBe(2);
  });

  it("never stops user work when the extension closes", async () => {
    const { service, invocations } = harness();
    service.dispose();
    expect(invocations).toEqual([]);
    await expect(service.start({ home: HOME })).rejects.toMatchObject({
      code: "AMBLE_LOCAL_HOST_DISPOSED",
    });
    await expect(service.stop({ home: HOME })).rejects.toMatchObject({
      code: "AMBLE_LOCAL_HOST_DISPOSED",
    });
    expect(invocations).toEqual([]);
  });

  it("stops only on an explicit request, with force as an explicit input", async () => {
    const { service, invocations } = harness({
      respond: (invocation) =>
        ok(
          invocation.verb === "status"
            ? statusJson({ localDaemon: "stopped", pid: null, listen: null })
            : payloadFor(invocation.verb),
        ),
    });
    const result = await service.stop({ home: HOME });
    expect(result.kind).toBe("stopped");
    expect(invocations.map((invocation) => invocation.verb)).toEqual(["stop", "status"]);
    const stop = invocations[0];
    expect(stop.argv).not.toContain("--force");

    const forced = harness();
    await forced.service.stop({ home: HOME, force: true });
    expect(forced.invocations[0].argv).toContain("--force");
  });

  it("reports an unconfirmed stop instead of claiming success", async () => {
    const { service } = harness({
      respond: (invocation) => {
        if (invocation.verb === "stop") {
          return failed("STOP_NOT_CONFIRMED", "pid 4242 in /secret did not exit");
        }
        return ok(payloadFor("status"));
      },
    });
    await expect(service.stop({ home: HOME })).rejects.toMatchObject({
      code: "AMBLE_LOCAL_HOST_CLI_FAILED",
      details: { cliCode: "STOP_NOT_CONFIRMED" },
    });
  });

  it("fails closed when no installed CLI is found", async () => {
    const { service } = harness({ resolveExecutable: () => null });
    await expect(service.status({ home: HOME })).rejects.toMatchObject({
      code: "AMBLE_LOCAL_HOST_CLI_MISSING",
    });
  });

  it("does not loop when the process port itself fails", async () => {
    let attempts = 0;
    const { service } = harness({
      respond: () => {
        attempts += 1;
        throw new Error("ENOENT /very/long/private/path/amble");
      },
    });
    await expect(service.status({ home: HOME })).rejects.toMatchObject({
      code: "AMBLE_LOCAL_HOST_CLI_MISSING",
    });
    expect(attempts).toBe(1);
  });

  it("uses a parent-supplied executable instead of searching PATH", async () => {
    const searched: string[] = [];
    const { service, invocations } = harness({
      executablePath: "/opt/amble/cli.js",
      resolveExecutable: () => {
        searched.push("called");
        return "/usr/local/bin/amble";
      },
    });
    await service.status({ home: HOME });
    expect(invocations[0].executable).toBe("/opt/amble/cli.js");
    expect(searched).toEqual([]);
  });

  it("reports the machine that actually runs the daemon, not the editor's other host", async () => {
    const { service } = harness({ executionMachineId: "remote-ssh-box-7" });
    const status = await service.status({ home: HOME });
    expect(status.executionMachineId).toBe("remote-ssh-box-7");
  });

  it("refuses a machine without an execution identity", () => {
    expect(() =>
      createLocalHostService({
        environment: { executionMachineId: "  ", canRunDaemon: true },
        isWorkspaceTrusted: () => true,
      }),
    ).toThrow(LocalHostError);
  });
});
