import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  realpathSync,
  rmSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
const here = dirname(fileURLToPath(import.meta.url));
const root = mkdtempSync(join(realpathSync(tmpdir()), "amble-c1-fixture-"));
const ruby = process.env.AMBLE_CACHE_ENV_TEST_RUBY;
assert(
  ruby && existsSync(ruby),
  "AMBLE_CACHE_ENV_TEST_RUBY must identify the reviewed prepared interpreter",
);
const payload = join(root, "toolchain/fastlane"),
  bin = join(payload, "bin"),
  rubyBin = join(payload, "ruby/bin");
const home = join(root, "fresh-home"),
  ambientHome = join(root, "ambient-home"),
  log = join(root, "events.jsonl"),
  marker = join(root, "ambient-loaded");
for (const p of [join(root, "scripts"), bin, rubyBin, ambientHome])
  mkdirSync(p, { recursive: true });
// Export shim only: installFastlane's production body is unchanged in each tested input.
writeFileSync(
  join(root, "scripts/adapter.mjs"),
  readFileSync(join(here, "vendor-fastlane.mjs"), "utf8") + "\nexport { installFastlane };\n",
);
writeFileSync(join(rubyBin, "ruby"), "#!/bin/sh\nexec " + JSON.stringify(ruby) + ' "$@"\n', {
  mode: 0o755,
});
// vendor-fastlane imports this sibling module; the shim must resolve it beside adapter.mjs.
writeFileSync(
  join(root, "scripts/ruby-license-notices.mjs"),
  readFileSync(join(here, "ruby-license-notices.mjs"), "utf8"),
);
const poison = join(root, "ambient.rb");
writeFileSync(
  poison,
  "File.write(" + JSON.stringify(marker) + ', "fixture ambient RUBYOPT loaded")\n',
);
writeFileSync(join(ambientHome, ".gemrc"), "---\nverbose: true\n");
const snapshot = `require 'json'\nFile.open(${JSON.stringify(log)}, 'a'){|f|f.puts JSON.generate({'phase'=>PHASE,'env'=>ENV.to_h})}\n`;
const helper = join(root, "helper.rb");
writeFileSync(helper, "PHASE='verifier'\n" + snapshot);
writeFileSync(join(bin, "fastlane"), '#!/usr/bin/env ruby\nPHASE="smoke"\n' + snapshot, {
  mode: 0o755,
});
writeFileSync(
  join(root, "run.mjs"),
  `import { installFastlane } from './scripts/adapter.mjs';\ninstallFastlane({config:{fastlaneVersion:'2.242.0'},gemsDir:${JSON.stringify(join(payload, "gems"))},binDir:${JSON.stringify(bin)},cacheRecipe:{helper:${JSON.stringify(helper)},lock:'inert',sha256:'inert',cache:'inert',metadata:'inert',childHome:${JSON.stringify(home)}}});\n`,
);
const ambient = {
  PATH: "/usr/bin:/bin:/usr/sbin:/sbin",
  HOME: ambientHome,
  RUBYOPT: "-r" + poison,
  RUBYLIB: join(root, "ambient-lib"),
  GEMRC: join(ambientHome, ".gemrc"),
  GEM_HOME: join(root, "ambient-gems"),
  GEM_PATH: join(root, "ambient-path"),
  BUNDLE_GEMFILE: join(root, "ambient-Gemfile"),
  BUNDLER_SETUP: poison,
  FASTLANE_USER_DIR: ambientHome,
  TMPDIR: join(root, "ambient-tmp"),
  LANG: "C",
};
try {
  execFileSync(process.execPath, [join(root, "run.mjs")], {
    env: ambient,
    stdio: "pipe",
    timeout: 15000,
  });
  const rows = readFileSync(log, "utf8").trim().split("\n").map(JSON.parse);
  for (const phase of ["verifier", "smoke"]) {
    await test(phase + " starts without ambient Ruby/Gem/plugin/settings variables", () => {
      const env = rows.find((r) => r.phase === phase)?.env;
      assert(env, "actual child invocation missing");
      for (const key of [
        "RUBYOPT",
        "RUBYLIB",
        "BUNDLE_GEMFILE",
        "BUNDLER_SETUP",
        "FASTLANE_USER_DIR",
      ])
        assert.equal(env[key], undefined, key);
      assert.equal(env.GEMRC, "/dev/null");
      assert.equal(env.GEM_HOME, join(payload, "gems"));
      assert.equal(env.GEM_PATH, join(payload, "gems"));
      assert.equal(env.PATH, [rubyBin, "/usr/bin", "/bin", "/usr/sbin", "/sbin"].join(":"));
    });
    await test(phase + " uses the same explicit fresh HOME and scoped TMPDIR", () => {
      const env = rows.find((r) => r.phase === phase).env;
      assert.equal(env.HOME, home);
      assert.equal(env.TMPDIR, join(home, "tmp"));
    });
  }
  await test("ambient RUBYOPT never executes before either Ruby entrypoint", () =>
    assert.equal(existsSync(marker), false));
} finally {
  rmSync(root, { recursive: true, force: true });
}
