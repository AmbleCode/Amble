import { describe, expect, test } from "vitest";
import {
  MINIMUM_SYSTEM_NODE,
  probeSystemNode,
  runProbeCommand,
  systemInstallEnvironment,
  trustedPathEntries,
  versionAtLeast,
  type ProbeRunner,
} from "./system-node.js";

interface Call {
  executable: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
}

/** A fake machine: `files` exist, and `nodes` maps each node executable to what it reports. */
function machine(input: {
  files: string[];
  nodes?: Record<string, { version: string; execPath: string } | "garbage" | "timeout">;
  npm?: Record<string, string | "timeout" | "fail">;
  links?: Record<string, string>;
}) {
  const calls: Call[] = [];
  const run: ProbeRunner = async (executable, args, options) => {
    calls.push({ executable, args, cwd: options.cwd, env: options.env });
    if (args[0] === "-p") {
      const node = input.nodes?.[executable];
      if (!node) return { code: 1, stdout: "", timedOut: false };
      if (node === "timeout") return { code: null, stdout: "", timedOut: true };
      if (node === "garbage") return { code: 0, stdout: "not json", timedOut: false };
      return {
        code: 0,
        stdout: JSON.stringify([node.version, node.execPath]),
        timedOut: false,
      };
    }
    const npm = input.npm?.[executable];
    if (npm === "timeout") return { code: null, stdout: "", timedOut: true };
    if (npm === "fail" || npm === undefined) return { code: 1, stdout: "", timedOut: false };
    return { code: 0, stdout: `${npm}\n`, timedOut: false };
  };
  return {
    calls,
    options: {
      run,
      isFile: async (candidate: string) => input.files.includes(candidate),
      resolveRealPath: async (candidate: string) => input.links?.[candidate] ?? candidate,
      cwd: "/neutral",
    },
  };
}

const NODE = "/opt/node/bin/node";
const CLI = "/opt/node/lib/node_modules/npm/bin/npm-cli.js";

describe("probeSystemNode", () => {
  test("accepts a new enough Node.js and npm and reports where npm's CLI is", async () => {
    const { calls, options } = machine({
      files: [NODE, CLI],
      nodes: { [NODE]: { version: "22.20.0", execPath: NODE } },
      npm: { [NODE]: "10.9.2" },
    });
    const result = await probeSystemNode({
      ...options,
      platform: "linux",
      pathEnv: "/usr/bin:/opt/node/bin",
      untrustedRoots: [],
    });
    expect(result).toEqual({
      status: "usable",
      node: NODE,
      nodeVersion: "22.20.0",
      npmCli: CLI,
      npmVersion: "10.9.2",
    });
    // Only version queries, never through a shell, always from the neutral directory.
    expect(calls.map((call) => call.args)).toEqual([
      ["-p", "JSON.stringify([process.versions.node,process.execPath])"],
      [CLI, "--version"],
    ]);
    expect(calls.every((call) => call.cwd === "/neutral")).toBe(true);
  });

  test("reports a Node.js older than the packages require without asking npm", async () => {
    const { calls, options } = machine({
      files: [NODE, CLI],
      nodes: { [NODE]: { version: "20.11.0", execPath: NODE } },
      npm: { [NODE]: "10.2.4" },
    });
    const result = await probeSystemNode({
      ...options,
      platform: "linux",
      pathEnv: "/opt/node/bin",
      untrustedRoots: [],
    });
    expect(result).toMatchObject({ status: "too-old", component: "node", nodeVersion: "20.11.0" });
    expect(calls).toHaveLength(1);
  });

  test("reports an npm older than the lockfiles need", async () => {
    const { options } = machine({
      files: [NODE, CLI],
      nodes: { [NODE]: { version: "22.20.0", execPath: NODE } },
      npm: { [NODE]: "9.8.1" },
    });
    expect(
      await probeSystemNode({
        ...options,
        platform: "linux",
        pathEnv: "/opt/node/bin",
        untrustedRoots: [],
      }),
    ).toMatchObject({ status: "too-old", component: "npm", npmVersion: "9.8.1" });
  });

  test("a missing Node.js is reported as missing", async () => {
    const { calls, options } = machine({ files: [] });
    expect(
      await probeSystemNode({
        ...options,
        platform: "linux",
        pathEnv: "/usr/bin:/opt/node/bin",
        untrustedRoots: [],
      }),
    ).toEqual({ status: "missing" });
    expect(calls).toHaveLength(0);
  });

  test("a version-manager shim is only asked who it really is; the real binary is used", async () => {
    const shim = "/home/u/.volta/bin/node";
    const real = "/home/u/.volta/tools/image/node/22.20.0/bin/node";
    const realCli = "/home/u/.volta/tools/image/node/22.20.0/lib/node_modules/npm/bin/npm-cli.js";
    const { calls, options } = machine({
      files: [shim, real, realCli],
      nodes: { [shim]: { version: "22.20.0", execPath: real } },
      npm: { [real]: "10.9.2" },
    });
    const result = await probeSystemNode({
      ...options,
      platform: "linux",
      pathEnv: "/home/u/.volta/bin",
      untrustedRoots: [],
    });
    expect(result).toMatchObject({ status: "usable", node: real, npmCli: realCli });
    expect(calls[1]!.executable).toBe(real);
  });

  test("a symlinked node resolves to the real install before npm is located", async () => {
    const link = "/usr/local/bin/node";
    const real = "/opt/homebrew/Cellar/node/22.20.0/bin/node";
    const cli = "/opt/homebrew/Cellar/node/22.20.0/lib/node_modules/npm/bin/npm-cli.js";
    const { options } = machine({
      files: [link, cli],
      nodes: { [link]: { version: "22.20.0", execPath: link } },
      npm: { [real]: "10.9.2" },
      links: { [link]: real },
    });
    expect(
      await probeSystemNode({
        ...options,
        platform: "linux",
        pathEnv: "/usr/local/bin",
        untrustedRoots: [],
      }),
    ).toMatchObject({ status: "usable", node: real, npmCli: cli });
  });

  test("a hung node times out and the next directory is tried", async () => {
    const slow = "/slow/bin/node";
    const { options } = machine({
      files: [slow, NODE, CLI],
      nodes: {
        [slow]: "timeout",
        [NODE]: { version: "24.1.0", execPath: NODE },
      },
      npm: { [NODE]: "11.0.0" },
    });
    expect(
      await probeSystemNode({
        ...options,
        platform: "linux",
        pathEnv: "/slow/bin:/opt/node/bin",
        untrustedRoots: [],
      }),
    ).toMatchObject({ status: "usable", node: NODE });
  });

  test("a hung npm is unusable, not a usable runtime", async () => {
    const { options } = machine({
      files: [NODE, CLI],
      nodes: { [NODE]: { version: "22.20.0", execPath: NODE } },
      npm: { [NODE]: "timeout" },
    });
    expect(
      await probeSystemNode({
        ...options,
        platform: "linux",
        pathEnv: "/opt/node/bin",
        untrustedRoots: [],
      }),
    ).toEqual({ status: "unusable", reason: "timeout" });
  });

  test.each([
    ["garbage output", { [NODE]: "garbage" as const }, [NODE, CLI], "node-failed"],
    [
      "no npm next to node",
      { [NODE]: { version: "22.20.0", execPath: NODE } },
      [NODE],
      "npm-not-found",
    ],
  ])("%s is unusable", async (_name, nodes, files, reason) => {
    const { options } = machine({ files, nodes });
    expect(
      await probeSystemNode({
        ...options,
        platform: "linux",
        pathEnv: "/opt/node/bin",
        untrustedRoots: [],
      }),
    ).toEqual({ status: "unusable", reason });
  });

  test("npm that exits with an error is unusable", async () => {
    const { options } = machine({
      files: [NODE, CLI],
      nodes: { [NODE]: { version: "22.20.0", execPath: NODE } },
      npm: { [NODE]: "fail" },
    });
    expect(
      await probeSystemNode({
        ...options,
        platform: "linux",
        pathEnv: "/opt/node/bin",
        untrustedRoots: [],
      }),
    ).toEqual({ status: "unusable", reason: "npm-failed" });
  });

  test("never runs a node found through a project directory or a relative PATH entry", async () => {
    const hijack = "/work/project/node_modules/.bin/node";
    const { calls, options } = machine({
      // Everything exists, so only the PATH filter can keep these out.
      files: [hijack, "/work/project/node", "bin/node", "node", NODE, CLI],
      nodes: {
        [hijack]: { version: "99.0.0", execPath: hijack },
        [NODE]: { version: "22.20.0", execPath: NODE },
      },
      npm: { [NODE]: "10.9.2", [hijack]: "99.0.0" },
    });
    const result = await probeSystemNode({
      ...options,
      platform: "linux",
      pathEnv: [
        "/work/project/node_modules/.bin",
        ".",
        "bin",
        "",
        "/work/project",
        "/opt/node/bin",
      ].join(":"),
      untrustedRoots: ["/work/project"],
    });
    expect(result).toMatchObject({ status: "usable", node: NODE });
    expect(calls.map((call) => call.executable)).toEqual([NODE, NODE]);
  });

  test("a PATH made only of project directories is treated as missing", async () => {
    const { calls, options } = machine({ files: ["/work/project/bin/node"] });
    expect(
      await probeSystemNode({
        ...options,
        platform: "linux",
        pathEnv: "/work/project/bin:relative",
        untrustedRoots: ["/work/project"],
      }),
    ).toEqual({ status: "missing" });
    expect(calls).toHaveLength(0);
  });

  test("passes a sanitized environment: no NODE_OPTIONS, proxy or npm config", async () => {
    const { calls, options } = machine({
      files: [NODE, CLI],
      nodes: { [NODE]: { version: "22.20.0", execPath: NODE } },
      npm: { [NODE]: "10.9.2" },
    });
    await probeSystemNode({
      ...options,
      platform: "linux",
      pathEnv: "/opt/node/bin",
      untrustedRoots: [],
      env: {
        HOME: "/home/u",
        VOLTA_HOME: "/home/u/.volta",
        NODE_OPTIONS: "--require /evil.js",
        NODE_PATH: "/evil",
        npm_config_registry: "https://evil.test/",
        HTTPS_PROXY: "http://proxy.test",
        PATH: "/evil",
      },
    });
    for (const call of calls) {
      expect(call.env.NODE_OPTIONS).toBeUndefined();
      expect(call.env.NODE_PATH).toBeUndefined();
      expect(call.env.npm_config_registry).toBeUndefined();
      expect(call.env.HTTPS_PROXY).toBeUndefined();
      expect(call.env.HOME).toBe("/home/u");
      expect(call.env.VOLTA_HOME).toBe("/home/u/.volta");
      expect(call.env.PATH).toBe("/opt/node/bin");
    }
  });

  test("Windows: finds node.exe and npm's CLI, comparing paths case-insensitively", async () => {
    const node = "C:\\Program Files\\nodejs\\node.exe";
    const cli = "C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js";
    const hijack = "C:\\Proj\\bin\\node.exe";
    const { calls, options } = machine({
      files: [node, cli, hijack],
      nodes: {
        [node]: { version: "22.20.0", execPath: node },
        [hijack]: { version: "99.0.0", execPath: hijack },
      },
      npm: { [node]: "10.9.2", [hijack]: "99.0.0" },
    });
    const result = await probeSystemNode({
      ...options,
      platform: "win32",
      pathEnv: '"c:\\proj\\BIN";C:\\Program Files\\nodejs;relative\\dir',
      untrustedRoots: ["C:\\proj"],
    });
    expect(result).toMatchObject({ status: "usable", node, npmCli: cli });
    expect(calls.every((call) => call.executable === node)).toBe(true);
  });
});

describe("trustedPathEntries", () => {
  test("drops relative, empty and duplicate entries and adds standard locations", () => {
    const entries = trustedPathEntries({
      platform: "linux",
      pathEnv: "/usr/bin::.:rel:/usr/bin:/opt/x",
      untrustedRoots: [],
    });
    expect(entries.slice(0, 2)).toEqual(["/usr/bin", "/opt/x"]);
    expect(entries).toContain("/opt/homebrew/bin");
    expect(entries.filter((entry) => entry === "/usr/bin")).toHaveLength(1);
  });
});

describe("versionAtLeast", () => {
  test.each([
    ["22.19.0", MINIMUM_SYSTEM_NODE, true],
    ["v22.19.1", MINIMUM_SYSTEM_NODE, true],
    ["22.18.9", MINIMUM_SYSTEM_NODE, false],
    ["24.0.0", MINIMUM_SYSTEM_NODE, true],
    ["21.99.99", MINIMUM_SYSTEM_NODE, false],
    ["nonsense", MINIMUM_SYSTEM_NODE, false],
  ])("%s >= %s is %s", (version, minimum, expected) => {
    expect(versionAtLeast(version, minimum)).toBe(expected);
  });
});

describe("runProbeCommand", () => {
  test("captures output and enforces its timeout on a real child", async () => {
    const env = { PATH: process.env.PATH } as NodeJS.ProcessEnv;
    const ok = await runProbeCommand(process.execPath, ["-p", "1+1"], {
      cwd: process.cwd(),
      env,
      timeoutMs: 20_000,
    });
    expect(ok).toMatchObject({ code: 0, timedOut: false });
    expect(ok.stdout.trim()).toBe("2");
    const slow = await runProbeCommand(process.execPath, ["-e", "setTimeout(()=>{},20000)"], {
      cwd: process.cwd(),
      env,
      timeoutMs: 300,
    });
    expect(slow.timedOut).toBe(true);
    const missing = await runProbeCommand("/definitely/not/here/node", [], {
      cwd: process.cwd(),
      env,
      timeoutMs: 1000,
    });
    expect(missing.code).toBeNull();
  });
});

test("system installs ignore the system npm's global config", () => {
  const env = systemInstallEnvironment(
    { PATH: "/x", npm_config_userconfig: "/root/npmrc" },
    "/root",
  );
  expect(env.npm_config_globalconfig).toMatch(/npmrc-global$/);
  expect(env.npm_config_userconfig).toBe("/root/npmrc");
});
