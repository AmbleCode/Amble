import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createServer } from "node:net";
import test from "node:test";
import { availableMetroPort, prepareWindowsDevelopment } from "./dev-windows-config.mjs";

async function fixture(run) {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-dev-config-"));
  try {
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test("fresh managed home persists effective listen and exact Metro origin", () =>
  fixture(async (root) => {
    const env = await prepareWindowsDevelopment(root, {}, async () => 8084);
    const config = JSON.parse(await readFile(path.join(env.AMBLE_HOME, "config.json"), "utf8"));
    assert.equal(env.AMBLE_LISTEN, config.daemon.listen);
    assert.equal(config.daemon.listen, "127.0.0.1:6768");
    assert.deepEqual(config.daemon.cors.allowedOrigins, ["http://localhost:8084"]);
    assert.equal(env.EXPO_DEV_URL, config.daemon.cors.allowedOrigins[0]);
    assert.equal(env.AMBLE_ELECTRON_FLAGS, "--remote-debugging-port=0");
  }));

test("existing managed config retains saved listen and unrelated changes", () =>
  fixture(async (root) => {
    const home = path.join(root, ".dev", "amble-home");
    await mkdir(home, { recursive: true });
    const config = {
      version: 2,
      providers: { saved: true },
      daemon: {
        listen: "127.0.0.1:6799",
        cors: { allowedOrigins: ["https://trusted.example"], custom: true },
        relay: { enabled: false },
      },
    };
    await writeFile(path.join(home, "config.json"), JSON.stringify(config));
    const env = await prepareWindowsDevelopment(root, { EXPO_PORT: "8085" });
    const next = JSON.parse(await readFile(path.join(home, "config.json"), "utf8"));
    assert.equal(env.AMBLE_LISTEN, "127.0.0.1:6799");
    assert.deepEqual(next, {
      ...config,
      daemon: {
        ...config.daemon,
        cors: {
          ...config.daemon.cors,
          allowedOrigins: ["https://trusted.example", "http://localhost:8085"],
        },
      },
    });
    const bytes = await readFile(path.join(home, "config.json"), "utf8");
    await prepareWindowsDevelopment(root, { EXPO_PORT: "8085" });
    assert.equal(await readFile(path.join(home, "config.json"), "utf8"), bytes);
  }));

test("custom home is byte-preserved and incomplete custom config fails before mutation", () =>
  fixture(async (root) => {
    const home = path.join(root, "custom");
    await mkdir(home);
    const file = path.join(home, "config.json");
    const bytes =
      '{ "daemon": { "listen": "127.0.0.1:6790", "cors": { "allowedOrigins": ["http://localhost:8086"] } } }';
    await writeFile(file, bytes);
    const env = await prepareWindowsDevelopment(root, { AMBLE_HOME: home, EXPO_PORT: "8086" });
    assert.equal(env.AMBLE_LISTEN, "127.0.0.1:6790");
    await assert.rejects(
      prepareWindowsDevelopment(root, { AMBLE_HOME: home, EXPO_PORT: "8087" }),
      /Custom development home/,
    );
    await assert.rejects(
      prepareWindowsDevelopment(root, {
        AMBLE_HOME: home,
        EXPO_PORT: "8086",
        AMBLE_LISTEN: "127.0.0.1:6780",
      }),
      /conflicts/,
    );
    assert.equal(await readFile(file, "utf8"), bytes);
  }));

test("legacy home, legacy port and generated debug flags retain their inputs", () =>
  fixture(async (root) => {
    const legacy = path.join(root, ".dev", "amble-home");
    await mkdir(legacy, { recursive: true });
    const env = await prepareWindowsDevelopment(root, {
      EXPO_PORT: "8081",
      AMBLE_DEV_DAEMON_PORT: "6788",
      AMBLE_ELECTRON_REMOTE_DEBUGGING_PORT: "9229",
    });
    assert.equal(env.AMBLE_HOME, legacy);
    assert.equal(env.AMBLE_LISTEN, "127.0.0.1:6788");
    assert.equal(env.AMBLE_ELECTRON_FLAGS, "--remote-debugging-port=9229");
  }));

test("explicit complete flags/profile/Metro port bypass generated defaults", () =>
  fixture(async (root) => {
    const flags = "--disable-gpu --remote-debugging-port=9333";
    const profile = path.join(root, "my-profile");
    const env = await prepareWindowsDevelopment(
      root,
      {
        EXPO_PORT: "8099",
        AMBLE_ELECTRON_FLAGS: flags,
        AMBLE_ELECTRON_REMOTE_DEBUGGING_PORT: "invalid",
        AMBLE_ELECTRON_USER_DATA_DIR: profile,
      },
      () => {
        throw new Error("must not select");
      },
    );
    assert.equal(env.AMBLE_ELECTRON_FLAGS, flags);
    assert.equal(env.AMBLE_ELECTRON_USER_DATA_DIR, profile);
    assert.equal(env.EXPO_PORT, "8099");
  }));

test("invalid config and an existing daemon record are preserved", () =>
  fixture(async (root) => {
    const home = path.join(root, ".dev", "amble-home");
    await mkdir(home, { recursive: true });
    const file = path.join(home, "config.json");
    await writeFile(file, "broken");
    await assert.rejects(prepareWindowsDevelopment(root, { EXPO_PORT: "8081" }), /invalid/);
    assert.equal(await readFile(file, "utf8"), "broken");
    await writeFile(file, "{}");
    await writeFile(path.join(home, "amble.pid"), "owned-by-other-launch");
    await assert.rejects(
      prepareWindowsDevelopment(root, { EXPO_PORT: "8081" }),
      /Stop this development/,
    );
    assert.equal(await readFile(file, "utf8"), "{}");
  }));

test("network listen is denied before dev configuration is written", () =>
  fixture(async (root) => {
    await assert.rejects(
      prepareWindowsDevelopment(root, { EXPO_PORT: "8081", AMBLE_LISTEN: "0.0.0.0:6768" }),
      /loopback/,
    );
    await assert.rejects(readFile(path.join(root, ".dev", "amble-home", "config.json")), {
      code: "ENOENT",
    });
  }));

test("real automatic selection returns a bounded free Metro port", async () => {
  const selected = await availableMetroPort();
  assert.ok(selected >= 8081 && selected <= 8089);
  if (selected === 8089) return;
  const occupied = createServer();
  await new Promise((resolve, reject) => {
    occupied.once("error", reject);
    occupied.listen(selected, "127.0.0.1", resolve);
  });
  try {
    assert.notEqual(await availableMetroPort(), selected);
  } finally {
    await new Promise((resolve) => occupied.close(resolve));
  }
});
