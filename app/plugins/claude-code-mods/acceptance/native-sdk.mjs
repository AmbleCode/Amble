// Run through run-native-sdk.ps1 with a pinned isolated Claude >=2.1.287 executable.
// Uses a private Claude home, a locally authored mod and a loopback model endpoint.
// No user plugins, credentials, marketplace downloads or model calls are needed.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import spawn from "cross-spawn";

const binary = process.argv[2];
assert(binary && path.isAbsolute(binary), "Supply an absolute Claude Code executable path.");
assert(
  process.platform === "win32" && process.env.LYRE_MODS_JOB_SUPERVISED === "1",
  "Run this Windows acceptance probe through run-native-sdk.ps1.",
);
const root = process.argv[3];
const report = process.argv[4];
assert(
  root && path.isAbsolute(root) && path.basename(root).startsWith("work-"),
  "Supervisor must supply its owned private home.",
);
assert(report && path.isAbsolute(report), "Supervisor must supply an absolute report path.");
const requireServer = createRequire(
  new URL("../../../packages/server/package.json", import.meta.url),
);
const env = {
  PATH: process.env.PATH ?? process.env.Path ?? "",
  ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
  ...(process.env.ComSpec ? { ComSpec: process.env.ComSpec } : {}),
  HOME: root,
  USERPROFILE: root,
  TEMP: root,
  TMP: root,
  APPDATA: root,
  LOCALAPPDATA: root,
  CLAUDE_CONFIG_DIR: path.join(root, "claude"),
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
  CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
  ANTHROPIC_API_KEY: "amble-local-fixture-only",
  ANTHROPIC_BASE_URL: "http://127.0.0.1:1",
};
// The SDK composes its env with process.env. Sanitize this acceptance process too,
// before loading the SDK, so inherited OAuth/API credentials cannot take precedence.
for (const key of Object.keys(process.env)) delete process.env[key];
Object.assign(process.env, env);
const { query } = await import(
  pathToFileURL(requireServer.resolve("@anthropic-ai/claude-agent-sdk")).href
);
const id = "amble-mods-probe@amble-local-acceptance";
const marker = "LYRE_MODS_NATIVE_SDK_PROBE";

async function cli(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, {
      cwd: root,
      env,
      windowsHide: true,
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let failure;
    const timeout = setTimeout(() => {
      failure = new Error(
        "Native acceptance CLI timeout; the result is unknown. Supervisor will terminate and confirm the whole job before cleanup.",
      );
      child.kill();
    }, 25_000);
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.resume();
    child.once("error", () => {
      failure ??= new Error("Native acceptance CLI could not start.");
    });
    child.once("close", (code) => {
      clearTimeout(timeout);
      if (failure) {
        reject(failure);
        return;
      }
      if (code !== 0) {
        reject(new Error(`Native acceptance CLI failed (${args[1] ?? args[0]}).`));
        return;
      }
      resolve(stdout);
    });
  });
}

async function session(expectEnabled, explicitPath) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25_000);
  const options = {
    cwd: path.join(root, "workspace"),
    pathToClaudeCodeExecutable: binary,
    env,
    settingSources: ["user", "project", "local"],
    permissionMode: "default",
    maxTurns: 1,
    abortController: controller,
    ...(explicitPath ? { plugins: [{ type: "local", path: explicitPath }] } : {}),
  };
  let loaded = false;
  let ran = false;
  let initialized = false;
  const messages = query({ prompt: "/lyre_mods_probe", options });
  try {
    for await (const message of messages) {
      if (message.type === "system" && message.subtype === "init") {
        initialized = true;
        loaded = message.plugins.some(
          (plugin) => plugin.name === "amble-mods-probe" || plugin.name === id,
        );
        if (!expectEnabled) break;
      }
      if (message.type === "result") {
        ran ||= typeof message.result === "string" && message.result.includes(marker);
        break;
      }
      if (message.type === "assistant")
        ran ||= message.message.content.some(
          (block) => block.type === "text" && block.text.includes(marker),
        );
    }
  } finally {
    controller.abort();
    messages.close();
    clearTimeout(timeout);
  }
  return { initialized, loaded, ran };
}

const results = {};
async function record(values) {
  Object.assign(results, values);
  // Persist each completed phase before starting another child. A supervisor
  // timeout can then retain earlier evidence even if this process is terminated.
  await writeFile(report, `${JSON.stringify(results)}\n`);
}

try {
  const version = (await cli(["--version"])).trim().match(/^(\d+\.\d+\.\d+)(?:\s|$)/)?.[1];
  assert(version, "Native executable did not report a stable version.");
  const [major, minor, patch] = version.split(".").map(Number);
  assert(
    major > 2 || (major === 2 && (minor > 1 || (minor === 1 && patch >= 287))),
    "Claude Code >=2.1.287 is required; refusing private fixture mutation.",
  );
  await record({ version });
  const pluginRoot = path.join(root, "marketplace", "probe");
  await Promise.all([
    mkdir(path.join(pluginRoot, ".claude-plugin"), { recursive: true }),
    mkdir(path.join(pluginRoot, "hooks"), { recursive: true }),
    mkdir(path.join(root, "marketplace", ".claude-plugin"), { recursive: true }),
    mkdir(path.join(root, "workspace"), { recursive: true }),
    mkdir(env.CLAUDE_CONFIG_DIR, { recursive: true }),
  ]);
  await writeFile(
    path.join(pluginRoot, ".claude-plugin", "plugin.json"),
    JSON.stringify({ name: "amble-mods-probe", version: "1.0.0" }),
  );
  await writeFile(
    path.join(pluginRoot, "hooks", "hooks.json"),
    JSON.stringify({ modules: ["./register.js"] }),
  );
  await writeFile(
    path.join(pluginRoot, "hooks", "register.js"),
    `export function register(on) { on('session.start', async ($, e, next) => { await $.command.register({ name: 'lyre_mods_probe', description: 'Local Amble acceptance probe' }); return next(e); }); on('command.run', { command: 'lyre_mods_probe' }, async () => ({ text: '${marker}' })); }`,
  );
  await writeFile(
    path.join(root, "marketplace", ".claude-plugin", "marketplace.json"),
    JSON.stringify({
      name: "amble-local-acceptance",
      owner: { name: "Amble acceptance fixture" },
      plugins: [{ name: "amble-mods-probe", source: "./probe" }],
    }),
  );
  await cli(["plugin", "marketplace", "add", path.join(root, "marketplace"), "--scope", "user"]);
  await cli(["plugin", "install", id, "--scope", "user", "--json"]);
  const installed = JSON.parse(await cli(["plugin", "list", "--json"]));
  assert(
    installed.some((plugin) => plugin.id === id && plugin.enabled),
    "Fixture not enabled in native user settings.",
  );
  const inherited = await session(true);
  await record({ inherited });
  const explicit = inherited.loaded && inherited.ran ? null : await session(true, pluginRoot);
  await record({ explicit });
  await cli(["plugin", "disable", id, "--scope", "user", "--json"]);
  const disabled = await session(false);
  await record({ disabled });
  assert(
    inherited.initialized && inherited.loaded && inherited.ran,
    "Native user plugins were not inherited and executed by the existing SDK settingsSources. Explicit loading evidence is reported for diagnosis.",
  );
  assert(
    disabled.initialized && !disabled.loaded,
    "Disabled native plugin still loaded in the SDK.",
  );
  await record({ failed: false });
} catch (error) {
  await record({
    failed: true,
    diagnostic: error instanceof Error ? error.message : "Native acceptance failed.",
  });
  throw new Error("Native SDK acceptance failed; see its private supervisor receipt.", {
    cause: error,
  });
}
// The supervisor terminates the entire job and confirms zero active descendants
// before removing this private home. This process never removes TEMP itself.
