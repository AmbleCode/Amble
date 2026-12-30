#!/usr/bin/env node
// Runs this build against the previous release, in both directions, on throwaway data.
//
//   npm install --prefix <dir> @amblecode/cli@<version>
//   node scripts/cross-version-check.mjs <dir>      (after `npm run build:server`)
//
// Covers: the previous client with this daemon and the reverse, the encrypted relay handshake both
// ways, a daemon home written by the previous release and opened by this one, the previous default
// home folder, and that a password given under an earlier variable name still protects the daemon.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const released = path.resolve(process.argv[2] ?? "");
const app = fileURLToPath(new URL("../", import.meta.url));
// The published command ships a shrinkwrap, so its libraries are installed beneath it, under the
// workspace names they alias.
const published = path.join(released, "node_modules", "@amblecode", "cli");
const fromReleased = (...parts) => path.join(published, "node_modules", "@getpaseo", ...parts);
const builds = {
  released: {
    cli: path.join(published, "bin", "paseo"),
    client: fromReleased("client", "dist", "daemon-client.js"),
    e2ee: fromReleased("relay", "dist", "e2ee.js"),
  },
  current: {
    cli: path.join(app, "packages", "cli", "bin", "paseo"),
    client: path.join(app, "packages", "client", "dist", "daemon-client.js"),
    e2ee: path.join(app, "packages", "relay", "dist", "e2ee.js"),
  },
};
for (const build of Object.values(builds)) {
  for (const file of Object.values(build)) assert.ok(fs.existsSync(file), `Missing ${file}`);
}

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "amble-cross-version-"));
const PASSWORD = "cross-version-check";
const results = [];
const step = async (name, run) => {
  await run();
  results.push(name);
  console.log(`ok - ${name}`);
};

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = net.createServer().once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

/** The environment without anything that could point a daemon at real data. */
function cleanEnv(extra) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^(AMBLE|LYRE|PASEO)_/i.test(key)),
  );
  return { ...env, ...extra };
}

async function connect(build, port, password) {
  const { DaemonClient } = await import(pathToFileURL(builds[build].client));
  const client = new DaemonClient({
    url: `ws://127.0.0.1:${port}/ws`,
    clientId: `cross-version-${build}`,
    clientType: "cli",
    connectTimeoutMs: 5000,
    ...(password ? { password } : {}),
  });
  await client.connect();
  return client;
}

async function startDaemon(build, env) {
  const port = await freePort();
  const child = spawn(process.execPath, [builds[build].cli, "daemon", "run"], {
    env: cleanEnv({
      AMBLE_LISTEN: `127.0.0.1:${port}`,
      AMBLE_RELAY_ENABLED: "false",
      AMBLE_DICTATION_ENABLED: "0",
      ...env,
    }),
    detached: process.platform !== "win32",
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  child.stdout.on("data", (data) => (log += data));
  child.stderr.on("data", (data) => (log += data));
  const stop = async () => {
    if (child.exitCode !== null) return;
    const exited = new Promise((resolve) => child.once("exit", resolve));
    // The command supervises a worker process, so the whole tree has to go.
    if (process.platform === "win32") {
      execFileSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
    } else {
      process.kill(-child.pid, "SIGTERM");
    }
    await exited;
  };
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline && child.exitCode === null) {
    const up = await fetch(`http://127.0.0.1:${port}/api/health`).then(
      () => true,
      () => false,
    );
    if (up) return { port, stop };
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  await stop();
  throw new Error(`The ${build} daemon did not start:\n${log.slice(-4000)}`);
}

async function withDaemon(build, env, run) {
  const daemon = await startDaemon(build, env);
  try {
    await run(daemon.port);
  } finally {
    await daemon.stop();
  }
}

function makeRepository(name) {
  const directory = path.join(scratch, name);
  fs.mkdirSync(directory, { recursive: true });
  const git = (...args) => execFileSync("git", ["-C", directory, ...args], { stdio: "ignore" });
  git("init", "-b", "main");
  git(
    "-c",
    "user.name=check",
    "-c",
    "user.email=check@example.com",
    "commit",
    "--allow-empty",
    "-m",
    "init",
  );
  return fs.realpathSync(directory);
}

/** What a client of either version does first, then a write and a read back. */
async function exercise(clientBuild, port, repository) {
  const client = await connect(clientBuild, port, PASSWORD);
  try {
    await client.fetchAgents();
    const opened = await client.openProject(repository);
    assert.equal(opened.error ?? null, null);
    const workspaces = await client.fetchWorkspaces();
    const listed = JSON.stringify(workspaces);
    assert.ok(listed.includes(path.basename(repository)), `${repository} is not listed: ${listed}`);
    await client.getDaemonConfig();
    return listed;
  } finally {
    await client.close();
  }
}

async function relayHandshake(clientBuild, daemonBuild) {
  const clientSide = await import(pathToFileURL(builds[clientBuild].e2ee));
  const daemonSide = await import(pathToFileURL(builds[daemonBuild].e2ee));
  const pipe = () => ({ onmessage: null, onclose: null, onerror: null, close() {} });
  const near = pipe();
  const far = pipe();
  const deliver = (to) => (data) =>
    void setImmediate(() => to.onmessage?.({ data, isBinary: typeof data !== "string" }));
  near.send = deliver(far);
  far.send = deliver(near);
  const keys = daemonSide.generateKeyPair();
  let received;
  const message = new Promise((resolve) => (received = resolve));
  const daemon = daemonSide.createDaemonChannel(far, keys, { onmessage: received });
  let opened;
  const open = new Promise((resolve) => (opened = resolve));
  const client = await clientSide.createClientChannel(
    near,
    daemonSide.exportPublicKey(keys.publicKey),
    {
      onopen: opened,
    },
  );
  await Promise.all([daemon, open]);
  await client.send("hello across versions");
  assert.equal(String(await message), "hello across versions");
}

const timeout = setTimeout(() => {
  console.error("Cross-version check timed out");
  process.exit(1);
}, 8 * 60_000);

try {
  for (const [client, daemon] of [
    ["released", "current"],
    ["current", "released"],
  ]) {
    await step(`relay handshake: ${client} client, ${daemon} daemon`, () =>
      relayHandshake(client, daemon),
    );
  }

  const userHome = path.join(scratch, "user");
  const previousHome = path.join(userHome, ".lyre-foundation");
  fs.mkdirSync(previousHome, { recursive: true });
  const first = makeRepository("first-project");
  const second = makeRepository("second-project");

  await step("current client, released daemon", () =>
    withDaemon("released", { AMBLE_HOME: previousHome, PASEO_PASSWORD: PASSWORD }, async (port) => {
      await exercise("current", port, first);
    }),
  );

  // No home variable: this daemon has to find the folder the released one wrote.
  const userEnv = { HOME: userHome, USERPROFILE: userHome };
  await step("released client, current daemon, home written by the released daemon", () =>
    withDaemon("current", { ...userEnv, PASEO_PASSWORD: PASSWORD }, async (port) => {
      const listed = await exercise("released", port, second);
      assert.ok(listed.includes("first-project"), "The released daemon's project is gone");
      assert.ok(!fs.existsSync(path.join(userHome, ".amble")), "A second home was created");
    }),
  );

  await step("released daemon reopens the home after the current one (downgrade)", () =>
    withDaemon("released", { AMBLE_HOME: previousHome, PASEO_PASSWORD: PASSWORD }, async (port) => {
      const listed = await exercise("released", port, second);
      assert.ok(listed.includes("first-project"));
    }),
  );

  for (const variable of ["PASEO_PASSWORD", "LYRE_PASSWORD", "AMBLE_PASSWORD"]) {
    await step(`${variable} protects the current daemon`, () =>
      withDaemon("current", { AMBLE_HOME: previousHome, [variable]: PASSWORD }, async (port) => {
        for (const clientBuild of ["released", "current"]) {
          await assert.rejects(connect(clientBuild, port), `${clientBuild} connected without it`);
          await assert.rejects(connect(clientBuild, port, "wrong"), "a wrong password was taken");
          await (await connect(clientBuild, port, PASSWORD)).close();
        }
      }),
    );
  }
  console.log(`${results.length} cross-version checks passed.`);
} finally {
  clearTimeout(timeout);
  fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
process.exit(0);
