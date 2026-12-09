import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { seedFirstRun } from "./dev-service.mjs";
import {
  assertSeedableHome,
  defaultSeedHome,
  liveDaemonPid,
  SeedRefusal,
  seedTestEnvironment,
} from "./seed-test-env.mjs";

const appRoot = path.resolve(import.meta.dirname, "..");
const dead = () => false;

function fakeCheckout() {
  const root = mkdtempSync(path.join(tmpdir(), "amble-seed-root-"));
  mkdirSync(path.join(root, ".dev"));
  return root;
}

test("the managed home is the checkout's .dev/amble-home", () => {
  assert.equal(defaultSeedHome("/work/app"), path.join("/work/app", ".dev", "amble-home"));
});

test("a home outside the checkout's .dev folder is refused", () => {
  const root = fakeCheckout();
  try {
    for (const requested of [
      path.join(tmpdir(), "elsewhere"),
      path.join(root, "not-dev", "amble-home"),
      path.join(root, ".dev", "nested", "amble-home"),
      path.join(root, ".dev"),
    ]) {
      assert.throws(
        () => assertSeedableHome({ root, requested, env: {}, alive: dead }),
        SeedRefusal,
      );
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a home variable that points at another home is refused", () => {
  const root = fakeCheckout();
  try {
    const home = path.join(root, ".dev", "amble-home");
    for (const name of ["AMBLE_HOME", "LYRE_HOME", "PASEO_HOME"]) {
      assert.throws(
        () =>
          assertSeedableHome({
            root,
            env: { [name]: path.join(tmpdir(), "real-home") },
            alive: dead,
          }),
        /not the home being seeded/,
      );
    }
    assert.equal(assertSeedableHome({ root, env: { AMBLE_HOME: home }, alive: dead }), home);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a home with a live daemon pid is refused and left untouched", () => {
  const root = fakeCheckout();
  try {
    const home = path.join(root, ".dev", "amble-home");
    mkdirSync(home);
    writeFileSync(
      path.join(home, "lyre.pid"),
      JSON.stringify({ pid: 4242, startedAt: "x", hostname: "h", uid: 0, listen: null }),
    );
    writeFileSync(path.join(home, "keep.txt"), "data");
    assert.throws(
      () => assertSeedableHome({ root, env: {}, alive: (pid) => pid === 4242 }),
      /daemon \(pid 4242\) is running/,
    );
    assert.equal(readFileSync(path.join(home, "keep.txt"), "utf8"), "data");
    assert.equal(assertSeedableHome({ root, env: {}, alive: dead }), home);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("an unreadable pid file is refused rather than guessed", () => {
  const root = fakeCheckout();
  try {
    const home = path.join(root, ".dev", "amble-home");
    mkdirSync(home);
    writeFileSync(path.join(home, "paseo.pid"), "not json");
    assert.throws(() => liveDaemonPid(home, dead), SeedRefusal);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a first run seeds only a home that has not been used", () => {
  const root = fakeCheckout();
  const seeded = [];
  const options = { root, platform: "linux", seed: ({ home }) => seeded.push(home) };
  const home = path.join(root, ".dev", "paseo-home");
  try {
    assert.equal(seedFirstRun("daemon", {}, options), true);
    assert.deepEqual(seeded, [home]);
    mkdirSync(home);
    writeFileSync(path.join(home, "config.json"), "{}");
    assert.equal(seedFirstRun("daemon", {}, options), true);
    writeFileSync(path.join(home, "keep.txt"), "data");
    assert.equal(seedFirstRun("daemon", {}, options), false);
    assert.equal(seeded.length, 2);
    rmSync(home, { recursive: true });
    assert.equal(seedFirstRun("daemon", { AMBLE_DEV_NO_SEED: "1" }, options), false);
    const kept = { AMBLE_DEV_KEEP_ENV: "1", PASEO_HOME: "/mine" };
    assert.equal(seedFirstRun("daemon", kept, options), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

const withoutTimes = (text) => text.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z|\b1\d{12}\b/g, "T");

// The daemon database holds each conversation's history. Compare its rows, not its bytes.
function databaseRows(file) {
  const database = new DatabaseSync(file);
  try {
    const tables = database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all();
    return tables.map(({ name }) => ({
      table: name,
      rows: database
        .prepare(`SELECT * FROM "${name}"`)
        .all()
        // Each history gets a fresh random epoch when it is first written.
        .map((row) => withoutTimes(JSON.stringify("epoch" in row ? { ...row, epoch: "-" } : row)))
        .sort(),
    }));
  } finally {
    database.close();
  }
}

function snapshot(dir) {
  const files = {};
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === "paseo.db") files[entry.name] = databaseRows(full);
      else if (!/\.sqlite|^paseo\.db-(?:wal|shm)$/.test(entry.name)) {
        const text = withoutTimes(readFileSync(full, "utf8"));
        const relative = path.relative(dir, full);
        // The schedule store names each file with a fresh random id; compare their contents.
        if (relative.startsWith("schedules")) {
          files.schedules = [
            ...(files.schedules ?? []),
            text.replace(/"id": "[^"]+"/, '"id": "-"'),
          ].sort();
        } else files[relative] = text;
      }
    }
  };
  walk(dir);
  return files;
}

test(
  "rebuilding replaces what was in the home with the same example data",
  { timeout: 180_000 },
  () => {
    const name = `seed-test-${process.pid}`;
    const home = path.join(appRoot, ".dev", name);
    const projectsRoot = mkdtempSync(path.join(tmpdir(), "amble-seed-projects-"));
    const env = { ...process.env, AMBLE_HOME: "", LYRE_HOME: "", PASEO_HOME: "" };
    delete env.AMBLE_HOME;
    delete env.LYRE_HOME;
    delete env.PASEO_HOME;
    try {
      const first = seedTestEnvironment({ home, projectsRoot }, { root: appRoot, env });
      assert.deepEqual(first.summary.bots, [
        "Scout",
        "Daily Digest",
        "Librarian",
        "Concierge",
        "Night Owl",
      ]);
      assert.equal(first.summary.projects.length >= 3, true);
      const before = snapshot(home);
      assert.ok(Object.keys(before).some((file) => file.endsWith("bots.json")));
      const history = before["paseo.db"].find(({ table }) => table === "timeline_rows");
      assert.ok(history.rows.length > 0, "the seeded chats have history");
      writeFileSync(path.join(home, "stray.txt"), "left over from a run");
      const second = seedTestEnvironment({ home, projectsRoot }, { root: appRoot, env });
      assert.deepEqual(second.summary, first.summary);
      const after = snapshot(home);
      assert.equal(existsSync(path.join(home, "stray.txt")), false);
      assert.deepEqual(after, before);
    } finally {
      rmSync(home, { recursive: true, force: true });
      rmSync(projectsRoot, { recursive: true, force: true });
    }
  },
);
