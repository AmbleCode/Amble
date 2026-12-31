import { PassThrough } from "node:stream";
import { EventEmitter } from "node:events";
import type { ChildProcess } from "node:child_process";
import { afterEach, expect, test, vi } from "vitest";
import { ProviderSetup } from "./index.js";
import { directKeySource } from "@getpaseo/protocol/direct-key-sources";
const { availability, terminate } = vi.hoisted(() => ({
  availability: vi.fn(),
  terminate: vi.fn(async () => "terminated"),
}));

test.each(["opencode-zen", "opencode-go", "groq"])(
  "%s stays unverified and never starts CLI login",
  async (id) => {
    const source = directKeySource(id)!;
    const run = vi.fn();
    const spawn = vi.fn();
    const service = new ProviderSetup(
      async () => ({
        base: source.agent,
        installed: true,
        keySource: source,
        settings: { env: { [source.env]: "invalid-key" } },
      }),
      run,
      spawn,
    );
    expect(await service.execute("direct-key-work", "login")).toMatchObject({
      auth: "unknown",
      login: "idle",
      canLogin: false,
      instructions: expect.stringContaining("PROVIDER_KEY_UNVERIFIED"),
    });
    expect(run).not.toHaveBeenCalled();
    expect(spawn).not.toHaveBeenCalled();
  },
);

test("missing saved native key never falls back to an unrelated CLI account", async () => {
  const run = vi.fn();
  const spawn = vi.fn();
  const service = new ProviderSetup(
    async () => ({ base: "codex", installed: true, keySource: directKeySource("codex") }),
    run,
    spawn,
  );
  expect(await service.execute("direct-key-work", "login")).toMatchObject({
    auth: "required",
    canLogin: false,
    login: "idle",
  });
  expect(run).not.toHaveBeenCalled();
  expect(spawn).not.toHaveBeenCalled();
});
vi.mock("../../../server/agent/provider-launch-config.js", () => ({
  resolveProviderLaunch: async () => ({ command: "provider", args: ["--profile", "test"] }),
  checkProviderLaunchAvailable: availability,
  createProviderEnvSpec: () => ({ envOverlay: { CUSTOM_HOME: "test" } }),
}));
vi.mock("../../../server/agent/providers/codex-app-server-agent.js", () => ({
  findDefaultCodexBinary: vi.fn(),
}));
vi.mock("../../../utils/tree-kill.js", () => ({ terminateWithTreeKill: terminate }));
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});
function fixture(base = "codex", installed = true) {
  availability.mockResolvedValue({ available: true, resolvedPath: "resolved-provider" });
  const child = Object.assign(new EventEmitter(), {
    kill: vi.fn(),
    pid: 123,
  }) as unknown as ChildProcess;
  const run = vi.fn(async () => ({
    stdout: base === "claude" ? '{"loggedIn":true}' : "Logged in",
    stderr: "",
  }));
  const spawn = vi.fn(() => child);
  const service = new ProviderSetup(async () => ({ base, installed }), run, spawn);
  return { service, run, spawn, child };
}
test("missing CLI prompts installation without authentication or login execution", async () => {
  const f = fixture("claude", false);
  expect(await f.service.execute("claude", "check")).toMatchObject({
    installed: false,
    canLogin: false,
    installUrl: "https://code.claude.com/docs/en/setup",
  });
  expect(f.run).not.toHaveBeenCalled();
  expect(f.spawn).not.toHaveBeenCalled();
});

test("OpenCode help points to the official installation section without starting software", async () => {
  const f = fixture("opencode", false);
  expect(await f.service.execute("opencode", "check")).toMatchObject({
    installed: false,
    installUrl: "https://opencode.ai/docs/#install",
  });
  expect(f.run).not.toHaveBeenCalled();
  expect(f.spawn).not.toHaveBeenCalled();
});
test("installed signed-in CLI is checked with the resolved command and environment", async () => {
  const f = fixture();
  expect(await f.service.execute("codex", "check")).toMatchObject({
    auth: "authenticated",
    login: "idle",
  });
  expect(f.run).toHaveBeenCalledWith(
    "resolved-provider",
    ["--profile", "test", "login", "status"],
    expect.objectContaining({
      timeout: 10000,
      maxBuffer: 16384,
      envOverlay: { CUSTOM_HOME: "test" },
    }),
  );
  expect(f.spawn).not.toHaveBeenCalled();
});
test("sign-in launches once, polls without duplicates, then checks authentication again", async () => {
  const f = fixture();
  // Status, the code sign-in probe, then status again while the sign-in runs.
  f.run
    .mockRejectedValueOnce({ code: 1 })
    .mockRejectedValueOnce({ code: 1 })
    .mockRejectedValueOnce({ code: 1 });
  expect(await f.service.execute("codex", "login")).toMatchObject({
    auth: "required",
    login: "running",
  });
  expect(await f.service.execute("codex", "login")).toMatchObject({ login: "running" });
  expect(f.spawn).toHaveBeenCalledTimes(1);
  f.child.emit("exit", 0);
  expect(await f.service.execute("codex", "check")).toMatchObject({
    auth: "authenticated",
    login: "idle",
  });
  f.service.dispose();
});
test("detects saved credentials before the interactive login process exits", async () => {
  const f = fixture();
  f.run.mockRejectedValueOnce({ code: 1 });
  await expect(f.service.execute("codex", "login")).resolves.toMatchObject({ login: "running" });
  await expect(f.service.execute("codex", "check")).resolves.toMatchObject({
    auth: "authenticated",
    login: "idle",
  });
  expect(f.spawn).toHaveBeenCalledTimes(1);
  expect(terminate).toHaveBeenCalledExactlyOnceWith(f.child, expect.anything());
  f.service.dispose();
});
test("timeouts, invalid output and unsupported providers never claim authentication", async () => {
  const f = fixture("claude");
  f.run.mockResolvedValueOnce({ stdout: "private malformed output", stderr: "" });
  expect(await f.service.execute("claude", "check")).toMatchObject({ auth: "unknown" });
  f.run.mockRejectedValueOnce({ code: "ETIMEDOUT" });
  expect(await f.service.execute("claude", "login")).toMatchObject({ auth: "unknown" });
  expect(f.spawn).not.toHaveBeenCalled();
  const custom = fixture("custom");
  expect(await custom.service.execute("custom", "check")).toMatchObject({
    auth: "unknown",
    canLogin: false,
  });
  expect(custom.run).not.toHaveBeenCalled();
});
test("failed login is reported and session disposal terminates a running process", async () => {
  const f = fixture();
  f.run.mockRejectedValue({ code: 1 });
  await f.service.execute("codex", "login");
  f.child.emit("exit", 1);
  expect(await f.service.execute("codex", "check")).toMatchObject({
    login: "failed",
    auth: "required",
  });
  await f.service.execute("codex", "login");
  f.service.dispose();
  expect(terminate).toHaveBeenCalled();
  await expect(f.service.execute("codex", "login")).rejects.toThrow();
});
test("closing during the authentication probe prevents a late login process", async () => {
  const f = fixture();
  let reject!: (reason: unknown) => void;
  f.run.mockImplementationOnce(
    () =>
      new Promise((_, fail) => {
        reject = fail;
      }),
  );
  const pending = f.service.execute("codex", "login");
  await vi.waitFor(() => expect(f.run).toHaveBeenCalled());
  await f.service.execute("codex", "cancel");
  reject({ code: 1 });
  await expect(pending).rejects.toThrow("PROVIDER_SETUP_CLOSED");
  expect(f.spawn).not.toHaveBeenCalled();
});

test("different providers check concurrently while duplicate checks stay blocked", async () => {
  const f = fixture();
  let complete!: (value: { stdout: string; stderr: string }) => void;
  f.run.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const codex = f.service.execute("codex", "check");
  await vi.waitFor(() => expect(f.run).toHaveBeenCalledTimes(1));
  await expect(f.service.execute("codex", "check")).rejects.toThrow("PROVIDER_SETUP_BUSY");
  await expect(f.service.execute("other", "check")).resolves.toMatchObject({
    auth: "authenticated",
  });
  complete({ stdout: "Logged in", stderr: "" });
  await expect(codex).resolves.toMatchObject({ auth: "authenticated" });
  f.service.dispose();
});

test("canceling one provider does not retire another provider's pending check", async () => {
  const f = fixture();
  let complete!: (value: { stdout: string; stderr: string }) => void;
  f.run.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const pending = f.service.execute("codex", "check");
  await vi.waitFor(() => expect(f.run).toHaveBeenCalledTimes(1));
  await f.service.execute("other", "cancel");
  complete({ stdout: "Logged in", stderr: "" });
  await expect(pending).resolves.toMatchObject({ auth: "authenticated" });
  f.service.dispose();
});

test("browser logins are independent and disposal terminates all owned processes", async () => {
  const f = fixture();
  const otherChild = Object.assign(new EventEmitter(), { pid: 456 }) as unknown as ChildProcess;
  f.spawn.mockReturnValueOnce(f.child).mockReturnValueOnce(otherChild);
  f.run.mockRejectedValue({ code: 1 });
  await expect(f.service.execute("codex", "login")).resolves.toMatchObject({ login: "running" });
  await expect(f.service.execute("other", "login")).resolves.toMatchObject({ login: "running" });
  expect(terminate).not.toHaveBeenCalled();
  await f.service.execute("codex", "cancel");
  expect(terminate).toHaveBeenCalledExactlyOnceWith(f.child, expect.anything());
  await expect(f.service.execute("other", "check")).resolves.toMatchObject({ login: "running" });
  f.service.dispose();
  expect(terminate).toHaveBeenCalledTimes(2);
  expect(terminate).toHaveBeenLastCalledWith(otherChild, expect.anything());
});

test("disposing during an authentication probe prevents every late login", async () => {
  const f = fixture();
  let fail!: (reason: unknown) => void;
  f.run.mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        fail = reject;
      }),
  );
  const pending = f.service.execute("codex", "login");
  await vi.waitFor(() => expect(f.run).toHaveBeenCalledTimes(1));
  f.service.dispose();
  fail({ code: 1 });
  await expect(pending).rejects.toThrow("PROVIDER_SETUP_CLOSED");
  expect(f.spawn).not.toHaveBeenCalled();
});

test.each(["authenticated", "required", "unknown"] as const)(
  "configured API key uses its own %s check and never CLI login",
  async (auth) => {
    const f = fixture();
    const checkKey = vi.fn(async () => ({ auth, instructions: "Key checked" }));
    const service = new ProviderSetup(
      async () => ({
        base: "codex",
        installed: true,
        settings: { env: { OPENAI_API_KEY: "test-secret" } },
      }),
      f.run,
      f.spawn,
      checkKey,
    );
    const result = await service.execute("direct-key-work", "login");
    expect(result).toMatchObject({ auth, canLogin: false, login: "idle" });
    expect(checkKey).toHaveBeenCalledExactlyOnceWith("codex", { OPENAI_API_KEY: "test-secret" });
    expect(f.run).not.toHaveBeenCalled();
    expect(f.spawn).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain("test-secret");
    service.dispose();
  },
);

test.each([
  [{ loggedIn: true, authMethod: "claude.ai", apiProvider: "firstParty" }, "authenticated"],
  [
    {
      loggedIn: true,
      authMethod: "claude.ai",
      apiProvider: "firstParty",
      configDirectory: "/managed/home",
    },
    "authenticated",
  ],
  [
    {
      loggedIn: true,
      authMethod: "claude.ai",
      apiProvider: "firstParty",
      configDirectory: "/other/home",
    },
    "required",
  ],
  [{ loggedIn: true, authMethod: "api_key", apiProvider: "firstParty" }, "required"],
  [{ loggedIn: true, authMethod: "oauth_token", apiProvider: "firstParty" }, "required"],
  [{ loggedIn: true, authMethod: "apiKeyHelper", apiProvider: "firstParty" }, "required"],
  [{ loggedIn: true, authMethod: "claude.ai", apiProvider: "thirdParty" }, "required"],
  [{ loggedIn: true }, "required"],
])(
  "copied Claude verification proves native subscription method and configured home: %j",
  async (status, auth) => {
    availability.mockResolvedValue({ available: true, resolvedPath: "resolved-provider" });
    const run = vi.fn(async () => ({ stdout: JSON.stringify(status), stderr: "" }));
    const service = new ProviderSetup(
      async () => ({ base: "claude", installed: true, nativeLoginHome: "/managed/home" }),
      run,
    );
    try {
      expect((await service.execute("cli-account-copy", "check")).auth).toBe(auth);
    } finally {
      service.dispose();
    }
  },
);

test("Amble Cloud computers never start a subscription sign-in and point to API keys", async () => {
  availability.mockResolvedValue({ available: true, resolvedPath: "resolved-provider" });
  const run = vi.fn().mockRejectedValue({ code: 1 });
  const spawn = vi.fn();
  const service = new ProviderSetup(
    async () => ({ base: "claude", installed: true }),
    run,
    spawn,
    undefined,
    undefined,
    undefined,
    undefined,
    () => true,
  );
  expect(await service.execute("claude", "login")).toMatchObject({
    auth: "required",
    login: "idle",
    canLogin: false,
    instructions: expect.stringContaining("API key"),
  });
  expect(spawn).not.toHaveBeenCalled();
});

test("Amble Cloud computers still report an existing signed-in account", async () => {
  availability.mockResolvedValue({ available: true, resolvedPath: "resolved-provider" });
  const run = vi.fn(async () => ({ stdout: "Logged in", stderr: "" }));
  const service = new ProviderSetup(
    async () => ({ base: "codex", installed: true }),
    run,
    vi.fn(),
    undefined,
    undefined,
    undefined,
    undefined,
    () => true,
  );
  expect(await service.execute("codex", "check")).toMatchObject({
    auth: "authenticated",
    canLogin: true,
  });
});

test("Claude code sign-in feeds only its own selected account process and expires after use", async () => {
  availability.mockResolvedValue({ available: true, resolvedPath: "resolved-provider" });
  const run = vi.fn(async (_command, args: string[]) => ({
    stdout: args.includes("--help") ? "--claudeai" : '{"loggedIn":false}',
    stderr: "",
  }));
  const stdout = new PassThrough();
  const stdin = new PassThrough();
  const submitted = vi.fn();
  stdin.on("data", (chunk: Buffer) => submitted(chunk.toString("utf8")));
  const child = Object.assign(new EventEmitter(), { stdin, stdout }) as unknown as ChildProcess;
  const spawn = vi.fn(() => child);
  const service = new ProviderSetup(
    async () => ({ base: "claude", installed: true, nativeLoginHome: "/selected/home" }),
    run,
    spawn,
  );
  try {
    expect(await service.execute("saved-claude", "check")).toMatchObject({
      canLoginWithCode: true,
    });
    expect(spawn).not.toHaveBeenCalled();
    await service.execute("saved-claude", "login-code");
    stdout.write("https://claude.ai/oauth/authorize?fixture\nPaste code here if prompted > ");
    expect(await service.execute("saved-claude", "check")).toMatchObject({
      acceptsAuthorizationCode: true,
      verificationUrl: "https://claude.ai/oauth/authorize?fixture",
    });
    await expect(
      service.submitAuthorizationCode("different-account", "fixture-code"),
    ).rejects.toThrow();
    await expect(
      service.submitAuthorizationCode("saved-claude", "fixture-code\nextra"),
    ).rejects.toThrow();
    const result = await service.submitAuthorizationCode("saved-claude", "fixture-code");
    expect(submitted.mock.calls).toEqual([["fixture-code\n"]]);
    expect(JSON.stringify(result)).not.toContain("fixture-code");
    await expect(service.submitAuthorizationCode("saved-claude", "fixture-code")).rejects.toThrow();
  } finally {
    service.dispose();
    stdout.destroy();
    stdin.destroy();
  }
});
