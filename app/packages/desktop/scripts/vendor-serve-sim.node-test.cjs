const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");

const { serveSimBuildEnv } = require("./vendor-serve-sim.cjs");

const apps = (names) => () => names;

test("serve-sim build picks the newest side-by-side Xcode 26 or later", () => {
  const env = serveSimBuildEnv(
    { PATH: "/usr/bin" },
    "/Applications",
    apps(["Xcode.app", "Xcode_16.4.app", "Xcode_26.0.1.app", "Xcode_26.3.app", "Xcode_26.2.app"]),
  );
  assert.equal(
    env.DEVELOPER_DIR,
    path.join("/Applications", "Xcode_26.3.app", "Contents", "Developer"),
  );
  assert.equal(env.PATH, "/usr/bin");
});

test("serve-sim build keeps an explicit DEVELOPER_DIR", () => {
  const env = { DEVELOPER_DIR: "/Applications/Xcode.app/Contents/Developer" };
  assert.equal(serveSimBuildEnv(env, "/Applications", apps(["Xcode_26.3.app"])), env);
});

test("serve-sim build leaves the environment alone without a side-by-side Xcode 26", () => {
  const env = { PATH: "/usr/bin" };
  assert.equal(serveSimBuildEnv(env, "/Applications", apps(["Xcode.app", "Xcode_16.4.app"])), env);
  assert.equal(
    serveSimBuildEnv(env, "/Applications", () => {
      throw new Error("missing");
    }),
    env,
  );
});
