import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import {
  seedFirstRun,
  serviceCommand,
  serviceEnvironment,
  windowsDevConfig,
} from "./dev-service.mjs";

test("paseo.json dev services contain no POSIX env prefixes", async () => {
  const config = JSON.parse(await readFile(join(import.meta.dirname, "..", "paseo.json"), "utf8"));
  for (const name of ["daemon", "app", "desktop"]) {
    assert.equal(config.scripts[name].command, `node ./scripts/dev-service.mjs ${name}`);
  }
});

test("service environment keeps the defaults the shell commands had", () => {
  const env = serviceEnvironment("desktop", { PASEO_WORKTREE_PATH: "/w", PASEO_PORT: "8090" });
  assert.equal(env.PASEO_LISTEN, "0.0.0.0:6768");
  assert.equal(env.PASEO_DEV_DAEMON_ENDPOINT, "localhost:6768");
  assert.equal(env.EXPO_PORT, "8090");
  assert.equal(env.PASEO_DEV_ROOT, "/w");
  assert.equal(serviceEnvironment("daemon", { PASEO_PORT: "7000" }).PASEO_LISTEN, "0.0.0.0:7000");
  assert.equal(serviceEnvironment("daemon", {}).PASEO_SKIP_DEV_SERVER_BUILD, "1");
});

test("Windows desktop runs the PowerShell launcher without the real install's home", () => {
  const plan = serviceCommand(
    "desktop",
    {
      AMBLE_HOME: "C:/real",
      LYRE_HOME: "C:/real",
      PASEO_HOME: "C:/real",
      LYRE_CLOUD_CONTROL_URL: "x",
      PATH: "p",
    },
    "win32",
  );
  assert.equal(plan.command, "powershell.exe");
  assert.ok(plan.args.at(-1).endsWith("dev.ps1"));
  assert.deepEqual(plan.env, { PATH: "p" });
});

test("no launcher passes the real install's home to a development service", () => {
  const real = { AMBLE_HOME: "/real", LYRE_HOME: "/real", PASEO_HOME: "/real" };
  const plan = serviceCommand("daemon", { ...real, PASEO_WORKTREE_PATH: "/w" }, "linux");
  assert.equal(plan.replaceEnv, true);
  assert.equal(plan.env.AMBLE_HOME, undefined);
  assert.equal(plan.env.LYRE_HOME, undefined);
  assert.equal(plan.env.PASEO_HOME, join("/w", ".dev", "paseo-home"));
});

test("a first run fills the home that the service reads", () => {
  const seeded = [];
  const options = (platform) => ({ platform, seed: ({ home }) => seeded.push(home) });
  const env = { AMBLE_HOME: "/real", PASEO_WORKTREE_PATH: "/nowhere" };
  assert.equal(seedFirstRun("daemon", env, options("win32")), true);
  assert.equal(seedFirstRun("desktop", env, options("win32")), true);
  assert.equal(seedFirstRun("desktop", env, options("linux")), true);
  assert.deepEqual(
    seeded,
    ["paseo-home", "amble-home", "paseo-home"].map((name) => join("/nowhere", ".dev", name)),
  );
});

test("POSIX hosts keep the bash launchers", () => {
  assert.equal(serviceCommand("desktop", {}, "linux").command, "bash");
});

test("assigned service ports are recorded in the managed home config", () => {
  const config = windowsDevConfig(
    { version: 1, daemon: { cors: { allowedOrigins: ["http://localhost:8081"] } } },
    "6800",
    "8100",
  );
  assert.equal(config.daemon.listen, "127.0.0.1:6800");
  assert.deepEqual(config.daemon.cors.allowedOrigins, [
    "http://localhost:8081",
    "http://localhost:8100",
  ]);
});
