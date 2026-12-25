import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { desktopExportEnvironment, exportDesktop } from "./export-desktop.mjs";

const url = "https://abcdefghijklmnopqrst.supabase.co";
const key = `sb_publishable_${"p".repeat(32)}`;
async function fixture(t, contents = "") {
  const directory = await mkdtemp(join(tmpdir(), "amble-desktop-export-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const dotenv = join(directory, ".env");
  await writeFile(dotenv, contents);
  return dotenv;
}

test("local desktop export maps the host public configuration without copying secrets", async (t) => {
  const dotenv = await fixture(
    t,
    [
      `SUPABASE_URL=${url}`,
      `SUPABASE_PUBLISHABLE_KEY=${key}`,
      "SUPABASE_SECRET_KEY=private-fixture",
      "AMBLE_SLACK_CLIENT_SECRET=private-slack-fixture",
    ].join("\n"),
  );
  const environment = { PATH: "keep", AMBLE_REQUIRE_ACCOUNT_CONFIG: "1" };
  const env = await desktopExportEnvironment({ dotenv, environment });
  assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, url);
  assert.equal(env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY, key);
  assert.equal(env.SUPABASE_SECRET_KEY, undefined);
  assert.equal(env.AMBLE_SLACK_CLIENT_SECRET, undefined);
  assert.equal(env.EXPO_NO_DOTENV, "1");
  assert.equal(env.AMBLE_WEB_PLATFORM, "electron");
  assert.deepEqual(environment, { PATH: "keep", AMBLE_REQUIRE_ACCOUNT_CONFIG: "1" });
});

test("hosted explicit Expo configuration takes precedence over local dotenv", async (t) => {
  const dotenv = await fixture(t, "SUPABASE_URL=invalid\nSUPABASE_PUBLISHABLE_KEY=sb_secret_bad");
  const env = await desktopExportEnvironment({
    dotenv,
    environment: {
      EXPO_PUBLIC_SUPABASE_URL: url,
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
    },
  });
  assert.equal(env.SUPABASE_URL, url);
  assert.equal(env.SUPABASE_PUBLISHABLE_KEY, key);
});

test("missing configuration permits local use but fails release export before starting Metro", async (t) => {
  const dotenv = await fixture(t);
  assert.equal(
    (await desktopExportEnvironment({ dotenv, environment: {} })).EXPO_PUBLIC_SUPABASE_URL,
    undefined,
  );
  let called = false;
  await assert.rejects(
    exportDesktop({
      dotenv,
      environment: { AMBLE_REQUIRE_ACCOUNT_CONFIG: "1" },
      run: () => {
        called = true;
        return { status: 0 };
      },
    }),
    /DESKTOP_PUBLIC_CONFIG_REQUIRED/,
  );
  assert.equal(called, false);
});

test("partial, conflicting and private configurations fail instead of using older local values", async (t) => {
  const dotenv = await fixture(t, `SUPABASE_URL=${url}\nSUPABASE_PUBLISHABLE_KEY=${key}`);
  for (const environment of [
    { EXPO_PUBLIC_SUPABASE_URL: url },
    { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: "sb_secret_bad" },
    {
      SUPABASE_URL: url,
      SUPABASE_PUBLISHABLE_KEY: key,
      EXPO_PUBLIC_SUPABASE_URL: "https://zyxwvutsrqponmlkjihgf.supabase.co",
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
    },
  ])
    await assert.rejects(
      desktopExportEnvironment({ dotenv, environment }),
      /ACCOUNT_PUBLIC_CONFIG_INVALID/,
    );
});

test("the actual export command uses validated settings, clears Metro and retains failed exits", async (t) => {
  const dotenv = await fixture(t);
  const result = await exportDesktop({
    dotenv,
    environment: { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key },
    args: ["--max-workers", "2"],
    run: (command, args, options) => {
      assert.equal(command, process.execPath);
      assert.deepEqual(args.slice(1), [
        "export",
        "--platform",
        "web",
        "--clear",
        "--max-workers",
        "2",
      ]);
      assert.equal(options.env.EXPO_PUBLIC_SUPABASE_URL, url);
      assert.match(options.cwd.replaceAll("\\", "/"), /app\/packages\/app$/);
      return { status: 23 };
    },
  });
  assert.equal(result, 23);
});

test("a constrained export passes the worker limit to Metro without changing the default or caller", async (t) => {
  const dotenv = await fixture(t);
  for (const [environment, args, expected] of [
    [{}, [], []],
    [{ AMBLE_DESKTOP_EXPORT_MAX_WORKERS: "1" }, [], ["--max-workers", "1"]],
    [{ AMBLE_DESKTOP_EXPORT_MAX_WORKERS: "1" }, ["--max-workers", "2"], ["--max-workers", "2"]],
    [{ AMBLE_DESKTOP_EXPORT_MAX_WORKERS: "1" }, ["--max-workers=2"], ["--max-workers=2"]],
  ]) {
    const original = [...args];
    await exportDesktop({
      dotenv,
      environment,
      args,
      run: (_command, actual) => {
        assert.deepEqual(actual.slice(5), expected);
        return { status: 0 };
      },
    });
    assert.deepEqual(args, original);
  }
});

test("invalid worker settings stop before Metro starts", async (t) => {
  const dotenv = await fixture(t);
  for (const workerLimit of ["", "0", "-1", "1.5", "1 --clear", "9007199254740992"]) {
    await assert.rejects(
      exportDesktop({
        dotenv,
        environment: { AMBLE_DESKTOP_EXPORT_MAX_WORKERS: workerLimit },
        run: () => assert.fail("Invalid worker settings must not start Metro"),
      }),
      /DESKTOP_EXPORT_WORKERS_INVALID/,
    );
  }
});

test("every desktop packaging entry and renderer staging export uses the same configuration owner", async () => {
  const root = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  for (const name of [
    "build:desktop",
    "build:desktop:mac:updates",
    "build:desktop:win:updates",
    "build:desktop:linux:updates",
  ])
    assert.match(root.scripts[name], /node scripts\/export-desktop\.mjs/);
  const app = JSON.parse(
    await readFile(new URL("../packages/app/package.json", import.meta.url), "utf8"),
  );
  assert.match(app.scripts["build:web:desktop"], /node ..\/..\/scripts\/export-desktop\.mjs/);
  assert.match(app.scripts["build:web:desktop"], /^npm --prefix ..\/.. run build:app-deps && /);
});
