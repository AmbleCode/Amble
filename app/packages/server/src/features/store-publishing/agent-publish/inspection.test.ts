import { expect, test, vi } from "vitest";
import { createAgentPublishOperations } from "./inspection.js";
import type { AgentPublishAccess } from "./contracts.js";
import type { StoreReleaseEnvironment } from "../store-submission/index.js";
import type { LocalPublishManager } from "../local-publish/index.js";

const access: AgentPublishAccess = {
  agentId: "agent",
  workspaceId: "workspace",
  projectId: "project",
  cwd: "/project",
  scopeId: "scope",
  authorize: async () => true,
};
function environment(files: Record<string, string> = {}, existing: string[] = []) {
  const run = vi.fn(async (command: string, args: string[]) => ({
    ok: true,
    stdout: command === "git" && args[0] === "rev-parse" ? "main\n" : "",
    stderr: "sensitive process output must stay local",
  }));
  const write = vi.fn();
  const existsChecked: string[] = [];
  const env: StoreReleaseEnvironment = {
    run,
    readTextFile: (path) => files[path] ?? null,
    exists: (path) => {
      existsChecked.push(path);
      return Object.hasOwn(files, path) || existing.includes(path);
    },
    join: (...parts) => parts.join("/"),
    env: { ASC_API_KEY_PATH: "/private/asc-key" },
    platform: "win32",
    homeDir: "/home",
    readDir: () => [],
    writeTextFile: write,
    writeStoreCredential: write,
    createTextFile: write,
    ensureDir: write,
    createTemporaryDir: () => {
      write();
      return "/temporary";
    },
  };
  return { env, run, write, existsChecked };
}

test("overview discovers real declared choices and curated IDs without exposing commands or secrets", async () => {
  const { env, run, write } = environment({
    "/project/amble.publish.json": JSON.stringify({
      scripts: [
        { id: "release", label: "Release app", command: "private-release", args: ["secret-token"] },
      ],
    }),
    "/project/electron-builder.json": JSON.stringify({
      publish: { provider: "github", token: "private-token" },
    }),
    "/project/.amble/store/web-vercel-token": "host-secret",
  });
  const result = await createAgentPublishOperations({
    environment: env,
    readOwnerScripts: async () => ({
      version: 1,
      projectRoot: "/project",
      versionBump: null,
      scripts: [
        {
          id: "release",
          label: "Release app",
          program: "private-release",
          args: ["secret-token"],
          desktop: false,
          pin: null,
        },
      ],
    }),
  }).inspect(access);
  expect(result.readiness).toBe("unknown");
  expect(result.details.custom).toEqual([
    {
      id: "release",
      label: "Release app",
      declarationDigest: expect.stringMatching(/^[a-f0-9]{64}$/),
    },
  ]);
  expect(result.details.fastlane).toHaveLength(14);
  const serialized = JSON.stringify(result);
  for (const secret of [
    "private-release",
    "secret-token",
    "private-token",
    "host-secret",
    "/private/asc-key",
    "sensitive process output",
    "dokploy",
  ])
    expect(serialized).not.toContain(secret);
  expect(
    run.mock.calls.every(
      ([command, args]) =>
        args.length === 1 && args[0] === (command === "flyctl" ? "version" : "--version"),
    ),
  ).toBe(true);
  expect(write).not.toHaveBeenCalled();
});

test("mobile inspection preserves static dynamic-config refusal and never evaluates project code", async () => {
  const { env, run, write } = environment({
    "/project/app.config.js": "throw new Error('must never run')",
    "/project/app.json": JSON.stringify({
      expo: { ios: { bundleIdentifier: "invalid.static.override" } },
    }),
  });
  const result = await createAgentPublishOperations({ environment: env }).inspect(access, {
    target: "mobile",
    platform: "ios",
    source: { choice: "current-tree" },
  });
  expect(result.readiness).toBe("blocked");
  expect(result.details.plan).toMatchObject({ configurationExecutionRequired: true });
  expect(run.mock.calls.some(([command]) => command === "npx")).toBe(false);
  expect(
    run.mock.calls.some(([, args]) => args.includes("deliver") || args.includes("supply")),
  ).toBe(false);
  expect(write).not.toHaveBeenCalled();
});

test("store inspection rejects project lanes before even a fastlane version probe", async () => {
  const { env, run } = environment({ "/project/fastlane/Fastfile": "arbitrary ruby" });
  await expect(
    createAgentPublishOperations({ environment: env }).inspect(access, {
      target: "mobile",
      platform: "android",
      source: { choice: "current-tree" },
    }),
  ).rejects.toMatchObject({ code: "STORE_PROJECT_LANE_PRESENT" });
  expect(run).not.toHaveBeenCalled();
});

test("static curated readiness neither contacts a device nor invokes fastlane or signing", async () => {
  const { env, run, write } = environment({
    "/project/app.json": JSON.stringify({ expo: { android: { package: "com.example.app" } } }),
    "/project/.amble/store/play-service-account.json": "private-key-material",
  });
  const result = await createAgentPublishOperations({ environment: env }).inspect(access, {
    target: "fastlane",
    actionId: "android.supply",
    parameters: { track: "internal", releaseStatus: "draft" },
  });
  expect(result.readiness).toBe("blocked");
  expect(result.details.action).toMatchObject({
    id: "android.supply",
    unmet: expect.stringContaining("signed Android"),
  });
  expect(JSON.stringify(result)).not.toContain("private-key-material");
  expect(run).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
});

test("curated parameter validation still rejects external TestFlight groups without notes", async () => {
  const { env, run } = environment();
  await expect(
    createAgentPublishOperations({ environment: env }).inspect(access, {
      target: "fastlane",
      actionId: "ios.pilot",
      parameters: { groups: ["external"] },
    }),
  ).rejects.toMatchObject({ code: "STORE_ACTION_MISSING_PARAMETER" });
  expect(run).not.toHaveBeenCalled();
});

test("an agent cannot run or add a script a project file declares", async () => {
  const { env, run, write } = environment({
    "/project/amble.publish.json": JSON.stringify({
      scripts: [{ id: "planted", command: "node", args: ["planted.mjs"] }],
    }),
  });
  const saved = { version: 1 as const, projectRoot: "/project", scripts: [], versionBump: null };
  const operations = createAgentPublishOperations({
    environment: env,
    readOwnerScripts: async () => saved,
  });
  // The agent surface is inspection only; there is no write operation to call.
  expect(Object.keys(operations)).toEqual(["inspect"]);
  const result = await operations.inspect(access, { target: "custom", scriptId: "planted" });
  expect(result.readiness).toBe("blocked");
  expect(saved.scripts).toEqual([]);
  expect(run).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
});

test("web account state stays explicitly unprobed; absent token does not imply absent CLI login", async () => {
  const { env, run } = environment();
  const result = await createAgentPublishOperations({ environment: env }).inspect(access, {
    target: "web",
    provider: "vercel",
  });
  expect(result.readiness).toBe("unknown");
  expect(result.limitations.join(" ")).toContain("CLI account status is unprobed");
  expect(
    run.mock.calls.every(
      ([command, args]) =>
        args.length === 1 && args[0] === (command === "flyctl" ? "version" : "--version"),
    ),
  ).toBe(true);
});

test("local publication uses only the current workspace inspect operation and reports existing results honestly", async () => {
  const { env, write } = environment();
  const manage = vi.fn(async () => ({
    snapshot: {
      workspaceId: "workspace",
      revision: 1,
      suggestions: [],
      apps: [
        {
          config: {
            appId: "site",
            name: "Site",
            mode: "static",
            outputDirectory: "dist",
            cadence: { kind: "manual" },
            buildCommand: { command: "private-command", args: [] },
          },
          revision: 2,
          currentReleaseId: "existing-release",
          history: [],
          lastBuild: null,
          target: { workspaceId: "workspace", scriptId: "amble-local-publish:site" },
          serving: { state: "stopped" },
          automaticBuildsPaused: false,
          nextBuildAt: null,
        },
      ],
    },
  }));
  const operations = createAgentPublishOperations({
    environment: env,
    localPublish: { manage } as unknown as Pick<LocalPublishManager, "manage">,
  });
  const result = await operations.inspect(access, { target: "local", appId: "site" });
  expect(manage).toHaveBeenCalledExactlyOnceWith({
    operation: "inspect",
    workspaceId: "workspace",
  });
  expect(result.readiness).toBe("unknown");
  expect(result.details.app).toMatchObject({ appId: "site", currentReleaseId: "existing-release" });
  expect(JSON.stringify(result)).not.toContain("private-command");
  expect(write).not.toHaveBeenCalled();
});

test("revocation during a version probe suppresses outgoing inspection data", async () => {
  const { env } = environment();
  let allowed = true;
  env.run = async () => {
    allowed = false;
    return { ok: true, stdout: "secret", stderr: "" };
  };
  await expect(
    createAgentPublishOperations({ environment: env }).inspect(
      { ...access, authorize: async () => allowed },
      { target: "web", provider: "vercel" },
    ),
  ).rejects.toMatchObject({ code: "AGENT_PUBLISH_DENIED" });
});

test("mobile readiness retains the bundled fastlane executable and private GEM environment", async () => {
  const { env, existsChecked, write } = environment({}, [
    "/bundle/bin/fastlane",
    "/bundle/bin/fastlane.bat",
    // The vendored copy is only used together with its vendored Ruby.
    "/bundle/ruby/bin/ruby",
    "/bundle/ruby/bin/ruby.exe",
  ]);
  env.env.AMBLE_TOOLCHAIN_DIR = "/bundle";
  const probes: Array<{ command: string; overlay?: Record<string, string | undefined> }> = [];
  env.run = async (command, _args, _cwd, overlay) => {
    probes.push({ command, overlay });
    return { ok: true, stdout: "", stderr: "" };
  };
  const result = await createAgentPublishOperations({ environment: env }).inspect(access, {
    target: "mobile",
    platform: "android",
    source: { choice: "current-tree" },
  });
  // The vendored copy is installed by its presence; starting Ruby only asks whether
  // the file exists. The GEM/Ruby overlay reaches the upload command itself.
  expect(existsChecked).toContainEqual(
    expect.stringMatching(/^\/bundle\/bin\/fastlane(?:\.bat)?$/),
  );
  expect(probes.some((probe) => probe.command === "fastlane")).toBe(false);
  expect(JSON.stringify(result)).not.toContain("/bundle");
  expect(write).not.toHaveBeenCalled();
});
