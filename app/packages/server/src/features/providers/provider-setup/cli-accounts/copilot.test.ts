import type { ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import path from "node:path";
import { expect, test, vi } from "vitest";
import {
  checkCopilotAccountAuth,
  copilotAccountLoginCommand,
  createCopilotNativeAccountSetup,
} from "./copilot.js";
import { copilotAccountEnv } from "../../../../server/agent/providers/copilot/index.js";
import type { spawnProcess } from "../../../../utils/spawn.js";
import { NativeAccountController } from "../native-controller.js";

function frame(value: unknown): Buffer {
  const body = JSON.stringify(value);
  return Buffer.from(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
}
function fixture(reply?: unknown) {
  const child = new EventEmitter() as ChildProcess;
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  const requests: unknown[] = [];
  child.stdin.on("data", (data: Buffer) => {
    requests.push(JSON.parse(data.toString().split("\r\n\r\n")[1]!));
    if (reply !== undefined) queueMicrotask(() => child.stdout!.emit("data", frame(reply)));
  });
  const spawn = vi.fn<typeof spawnProcess>().mockReturnValue(child);
  const terminate = vi.fn(async () => {});
  const input = {
    command: "copilot-fixture",
    args: ["--log-level", "error"],
    home: path.resolve("selected-home"),
    options: {
      envOverlay: { COPILOT_HOME: "other-home", GH_TOKEN: "fixture-secret" },
      baseEnv: { GITHUB_TOKEN: "fixture-secret" },
    },
  };
  return { child, requests, spawn, terminate, input };
}

test("native auth status uses SDK transport only and account isolation wins over inherited env", async () => {
  const f = fixture({
    jsonrpc: "2.0",
    id: 1,
    result: {
      isAuthenticated: true,
      authType: "user",
      login: "private-user",
      message: "private-path",
    },
  });
  expect(await checkCopilotAccountAuth(f.input, f)).toEqual({ auth: "authenticated" });
  expect(f.spawn).toHaveBeenCalledWith(
    "copilot-fixture",
    ["--log-level", "error", "--headless", "--stdio", "--no-auto-update"],
    expect.objectContaining({
      envOverlay: expect.objectContaining({
        COPILOT_HOME: f.input.home,
        GH_TOKEN: "",
        GITHUB_TOKEN: "",
        COPILOT_GITHUB_TOKEN: "",
        GH_CONFIG_DIR: path.join(f.input.home, "gh"),
      }),
    }),
  );
  expect(f.requests).toEqual([{ jsonrpc: "2.0", id: 1, method: "auth.getStatus", params: {} }]);
  expect(f.terminate).toHaveBeenCalledOnce();
  expect(f.child.stdout?.destroyed).toBe(true);
});
test("native unauthenticated verdict requires login; exit success and non-user auth cannot prove it", async () => {
  const f = fixture({ jsonrpc: "2.0", id: 1, result: { isAuthenticated: false } });
  expect(await checkCopilotAccountAuth(f.input, f)).toEqual({ auth: "required" });
  for (const authType of ["gh-cli", "env", "token", "api-key", undefined]) {
    const other = fixture({ jsonrpc: "2.0", id: 1, result: { isAuthenticated: true, authType } });
    expect(await checkCopilotAccountAuth(other.input, other)).toEqual({
      auth: "unknown",
      diagnosticCode: "COPILOT_ACCOUNT_SETUP_UNAVAILABLE",
    });
  }
});
test("malformed, failed and bounded output never leak account names, paths or stderr", async () => {
  for (const reply of [
    { jsonrpc: "2.0", id: 1, error: { message: "private-token private-path" } },
    { jsonrpc: "2.0", id: 1, result: { isAuthenticated: "yes" } },
    { id: 1, result: { isAuthenticated: true, authType: "user" } },
  ]) {
    const f = fixture(reply);
    expect(await checkCopilotAccountAuth(f.input, f)).toEqual({
      auth: "unknown",
      diagnosticCode: "COPILOT_ACCOUNT_SETUP_UNAVAILABLE",
    });
    expect(f.terminate).toHaveBeenCalledOnce();
  }
  const f = fixture();
  const result = checkCopilotAccountAuth(f.input, f);
  f.child.stderr!.emit("data", Buffer.alloc(65537, "x"));
  expect(await result).toEqual({
    auth: "unknown",
    diagnosticCode: "COPILOT_ACCOUNT_SETUP_UNAVAILABLE",
  });
});
test("split UTF-8 frames and unrelated notifications are accepted without status side effects", async () => {
  const f = fixture();
  const result = checkCopilotAccountAuth(f.input, f);
  f.child.stdout!.emit(
    "data",
    frame({ jsonrpc: "2.0", method: "notification", params: { marker: "private" } }),
  );
  const reply = frame({
    jsonrpc: "2.0",
    id: 1,
    result: { isAuthenticated: true, authType: "user", login: "fixture-☀" },
  });
  f.child.stdout!.emit("data", reply.subarray(0, 17));
  f.child.stdout!.emit("data", reply.subarray(17));
  expect(await result).toEqual({ auth: "authenticated" });
  expect(f.requests).toHaveLength(1);
});
test("timeout, cancellation, spawn failure and premature exit dispose owned status process", async () => {
  const f = fixture();
  expect(await checkCopilotAccountAuth(f.input, { ...f, timeoutMs: 5 })).toEqual({
    auth: "unknown",
    diagnosticCode: "COPILOT_ACCOUNT_SETUP_UNAVAILABLE",
  });
  expect(f.terminate).toHaveBeenCalledOnce();
  const abort = new AbortController(),
    pending = fixture();
  const promise = checkCopilotAccountAuth({ ...pending.input, signal: abort.signal }, pending);
  abort.abort();
  expect((await promise).auth).toBe("unknown");
  expect(pending.terminate).toHaveBeenCalledOnce();
  const before = fixture();
  expect(
    (await checkCopilotAccountAuth({ ...before.input, signal: abort.signal }, before)).auth,
  ).toBe("unknown");
  expect(before.spawn).not.toHaveBeenCalled();
  const failure = fixture();
  failure.spawn.mockImplementation(() => {
    throw new Error("private-token private-path");
  });
  expect((await checkCopilotAccountAuth(failure.input, failure)).auth).toBe("unknown");
  const exited = fixture();
  const exiting = checkCopilotAccountAuth(exited.input, exited);
  exited.child.emit("exit", 0);
  expect((await exiting).auth).toBe("unknown");
  expect(exited.terminate).toHaveBeenCalledOnce();
});
test("login command uses native web flow, retains safe command prefix and exposes no output", () => {
  const home = path.resolve("selected-home");
  const result = copilotAccountLoginCommand({
    command: "copilot-fixture",
    args: ["--log-level", "error"],
    home,
    options: { envOverlay: { GH_TOKEN: "fixture-secret", COPILOT_HOME: "other-home" } },
  });
  expect(result.args).toEqual(["--log-level", "error", "login", "--web-flow"]);
  expect(result.options.envOverlay).toMatchObject({ COPILOT_HOME: home, GH_TOKEN: "" });
  expect(result.options.stdio).toBe("ignore");
  expect(() =>
    copilotAccountLoginCommand({ command: "copilot", home, args: ["--auth-token-env=OTHER"] }),
  ).toThrow("COPILOT_ACCOUNT_COMMAND_CONFLICT");
});

function setupFixture(loginTimeoutMs = 180000) {
  const auth = { isAuthenticated: false, authType: "user" };
  const login = new EventEmitter() as ChildProcess;
  const spawn = vi
    .fn<typeof spawnProcess>()
    .mockImplementation((_command, args) =>
      args.includes("login")
        ? login
        : fixture({ jsonrpc: "2.0", id: 1, result: { ...auth } }).child,
    );
  const terminate = vi.fn(async () => {});
  const home = path.resolve("selected-home");
  const settings = {
    command: { mode: "replace" as const, argv: ["configured-copilot", "--log-level", "error"] },
    env: { ...copilotAccountEnv(home), RETAINED_SETTING: "fixture" },
  };
  const setup = createCopilotNativeAccountSetup(
    { runtimeSettings: settings, selectedAccountHome: home, cwd: path.resolve("approved-project") },
    {
      spawn,
      terminate,
      loginTimeoutMs,
      run: vi.fn().mockRejectedValue(new Error("help unavailable")),
    },
  );
  return { setup: setup!, login, spawn, terminate, home, settings, auth };
}

test("native setup seam waits for login completion and selected native proof, retaining effective settings", async () => {
  const { setup, login, spawn, terminate, home, settings, auth } = setupFixture();
  expect(setup).toBeDefined();
  const settled = vi.fn();
  const result = setup.login();
  void result.then(settled);
  expect(setup.login()).toBe(result);
  await vi.waitFor(() => expect(spawn).toHaveBeenCalledTimes(2));
  expect(settled).not.toHaveBeenCalled();
  expect(spawn.mock.calls[0]?.[0]).toBe("configured-copilot");
  expect(spawn.mock.calls[1]?.[1]).toEqual(["--log-level", "error", "login", "--web-flow"]);
  expect(spawn.mock.calls[1]?.[2]).toMatchObject({
    cwd: path.resolve("approved-project"),
    envOverlay: { RETAINED_SETTING: "fixture", COPILOT_HOME: home },
  });
  auth.isAuthenticated = true;
  login.emit("exit", 0);
  expect(await result).toEqual({ auth: "authenticated" });
  expect(spawn).toHaveBeenCalledTimes(3);
  await setup.cancel();
  expect(terminate).not.toHaveBeenCalledWith(login);
  expect(
    createCopilotNativeAccountSetup({
      service: "unknown",
      runtimeSettings: settings,
      selectedAccountHome: home,
    }),
  ).toBeUndefined();
  expect(
    createCopilotNativeAccountSetup({
      runtimeSettings: { env: { COPILOT_GITHUB_TOKEN: "fixture-key" } },
    }),
  ).toBeUndefined();
});

test("shared native controller keeps Copilot login running until completion and invokes activation proof", async () => {
  const f = setupFixture();
  const controller = new NativeAccountController();
  const proof = vi.fn();
  const input = {
    provider: "copilot-fixture",
    action: "login" as "login" | "check",
    state: {
      installed: true,
      auth: "unknown" as const,
      login: "idle" as const,
      canLogin: false,
      instructions: "",
    },
    create: () => f.setup,
    requireCurrent: () => {},
    onAuthenticated: proof,
  };
  try {
    expect(await controller.check(input)).toMatchObject({ auth: "required", login: "running" });
    await vi.waitFor(() =>
      expect(f.spawn.mock.calls.some((call) => call[1].includes("login"))).toBe(true),
    );
    expect(await controller.check({ ...input, action: "check" })).toMatchObject({
      login: "running",
    });
    f.auth.isAuthenticated = true;
    expect(await controller.check({ ...input, action: "check" })).toMatchObject({
      auth: "required",
      login: "running",
    });
    expect(proof).not.toHaveBeenCalled();
    f.login.emit("exit", 0);
    await vi.waitFor(() => expect(proof).toHaveBeenCalledOnce());
    expect(await controller.check({ ...input, action: "check" })).toMatchObject({
      auth: "authenticated",
      login: "idle",
    });
  } finally {
    controller.dispose();
  }
});

test("login success exit still requires fresh user auth; native errors remain redacted", async () => {
  for (const [code, authenticated, authType, expected] of [
    [0, false, "user", "required"],
    [0, true, "env", "unknown"],
    [1, true, "user", "unknown"],
  ] as const) {
    const f = setupFixture();
    const result = f.setup.login();
    await vi.waitFor(() => expect(f.spawn).toHaveBeenCalledTimes(2));
    f.auth.isAuthenticated = authenticated;
    f.auth.authType = authType;
    f.login.emit("exit", code);
    expect((await result).auth).toBe(expected);
    await f.setup.cancel();
  }
  const f = setupFixture();
  const result = f.setup.login();
  await vi.waitFor(() => expect(f.spawn).toHaveBeenCalledTimes(2));
  f.login.emit("error", new Error("private-token private-path stderr"));
  expect(await result).toEqual({
    auth: "unknown",
    diagnosticCode: "COPILOT_ACCOUNT_SETUP_UNAVAILABLE",
  });
  expect(f.terminate).toHaveBeenCalledWith(f.login);
});

test("cancel and bounded timeout settle pending login, terminate it and reject late auth", async () => {
  for (const timed of [false, true]) {
    const f = setupFixture(timed ? 100 : 180000);
    const result = f.setup.login();
    await vi.waitFor(() => expect(f.spawn).toHaveBeenCalledTimes(2), { interval: 1 });
    if (!timed) await f.setup.cancel();
    expect(await result).toEqual({
      auth: "unknown",
      diagnosticCode: "COPILOT_ACCOUNT_SETUP_UNAVAILABLE",
    });
    expect(f.terminate).toHaveBeenCalledWith(f.login);
    f.auth.isAuthenticated = true;
    f.login.emit("exit", 0);
    await Promise.resolve();
    expect(f.spawn).toHaveBeenCalledTimes(2);
  }
});

test("cancel during lazy native setup resolution prevents login and status spawn", async () => {
  const f = fixture();
  let resolve!: (value: { command: string; args: string[]; source: "default" }) => void;
  const launch = new Promise<{ command: string; args: string[]; source: "default" }>((done) => {
    resolve = done;
  });
  const setup = createCopilotNativeAccountSetup(
    { runtimeSettings: { env: copilotAccountEnv(f.input.home) } },
    { ...f, resolveLaunch: async () => launch },
  );
  const result = setup!.login();
  await setup!.cancel();
  resolve({ command: "fixture", args: [], source: "default" });
  expect((await result).auth).toBe("unknown");
  expect(f.spawn).not.toHaveBeenCalled();
});

test("cancel during final native proof aborts the probe and discards late authentication", async () => {
  const f = setupFixture();
  const result = f.setup.login();
  await vi.waitFor(() => expect(f.spawn).toHaveBeenCalledTimes(2));
  const pending = fixture();
  f.spawn.mockImplementationOnce(() => pending.child);
  f.login.emit("exit", 0);
  await vi.waitFor(() => expect(f.spawn).toHaveBeenCalledTimes(3));
  await f.setup.cancel();
  expect(await result).toEqual({
    auth: "unknown",
    diagnosticCode: "COPILOT_ACCOUNT_SETUP_UNAVAILABLE",
  });
  await vi.waitFor(() => expect(pending.child.stdout?.destroyed).toBe(true));
  pending.child.stdout!.emit(
    "data",
    frame({
      jsonrpc: "2.0",
      id: 1,
      result: { isAuthenticated: true, authType: "user", login: "private-user" },
    }),
  );
  expect((await result).auth).toBe("unknown");
  expect(f.terminate).toHaveBeenCalledWith(pending.child);
});
