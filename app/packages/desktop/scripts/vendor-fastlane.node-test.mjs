import assert from "node:assert/strict";
import test from "node:test";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  assertNoSymlinks,
  collectLicenses,
  copyRubyTree,
  createFastlaneInstallEnvironment,
  normalizeBinstub,
  resetVendorOutput,
  rebrandTerminalNotifierIcons,
} from "./vendor-fastlane.mjs";

function fixture(t) {
  const root = mkdtempSync(path.join(tmpdir(), "amble-vendor-fastlane-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test("vendoring and its smoke disable fastlane usage and update checks", () => {
  const env = createFastlaneInstallEnvironment({
    rubyBin: path.resolve("owned-ruby/bin"),
    gemsDir: path.resolve("owned-gems"),
    ambient: {
      PATH: "ambient-path",
      FASTLANE_OPT_OUT_USAGE: "0",
      FASTLANE_SKIP_UPDATE_CHECK: "0",
      RUBYOPT: "ambient-ruby-options",
      GEM_HOME: "ambient-gems",
    },
  });
  assert.equal(env.FASTLANE_OPT_OUT_USAGE, "1");
  assert.equal(env.FASTLANE_SKIP_UPDATE_CHECK, "1");
  assert.equal(env.GEM_HOME, path.resolve("owned-gems"));
  assert.equal(env.GEM_PATH, path.resolve("owned-gems"));
  assert.equal(env.RUBYOPT, "ambient-ruby-options");
  assert.equal(env.PATH, `${path.resolve("owned-ruby/bin")}${path.delimiter}ambient-path`);
});

test("cache smoke disables fastlane reporting while retaining its confined environment", () => {
  const childHome = path.resolve("owned-home");
  const env = createFastlaneInstallEnvironment({
    rubyBin: path.resolve("owned-ruby/bin"),
    gemsDir: path.resolve("owned-gems"),
    cacheRecipe: { childHome },
    ambient: {
      PATH: "ambient-path",
      FASTLANE_OPT_OUT_USAGE: "0",
      FASTLANE_SKIP_UPDATE_CHECK: "0",
      RUBYOPT: "ambient-ruby-options",
      BUNDLE_GEMFILE: "ambient-Gemfile",
      GEM_HOME: "ambient-gems",
    },
  });
  assert.equal(env.FASTLANE_OPT_OUT_USAGE, "1");
  assert.equal(env.FASTLANE_SKIP_UPDATE_CHECK, "1");
  assert.equal(env.GEM_HOME, path.resolve("owned-gems"));
  assert.equal(env.GEM_PATH, path.resolve("owned-gems"));
  assert.equal(env.RUBYOPT, undefined);
  assert.equal(env.BUNDLE_GEMFILE, undefined);
  assert.equal(env.HOME, childHome);
  assert.equal(env.TMPDIR, path.join(childHome, "tmp"));
  assert.equal(env.PATH.includes("ambient-path"), false);
});

test("accepts an ordinary vendored tree", (t) => {
  const root = fixture(t);
  mkdirSync(path.join(root, "ruby", "bin"), { recursive: true });
  mkdirSync(path.join(root, "gems"), { recursive: true });
  writeFileSync(path.join(root, "ruby", "bin", "ruby"), "binary fixture");
  writeFileSync(path.join(root, "VERSION"), "fastlane=fixture\n");
  assert.doesNotThrow(() => assertNoSymlinks(root));
});

test("rejects a symlink anywhere in the vendored tree", (t) => {
  const root = fixture(t);
  mkdirSync(path.join(root, "ruby", "lib"), { recursive: true });
  writeFileSync(path.join(root, "ruby", "lib", "libruby.dylib"), "binary fixture");
  symlinkSync(
    path.join(root, "ruby", "lib", "libruby.dylib"),
    path.join(root, "ruby", "lib", "libruby.3.3.dylib"),
    "file",
  );
  assert.throws(() => assertNoSymlinks(root), /symlink/);
});

test("retains all Ruby and gem licenses and notices byte for byte", (t) => {
  const root = fixture(t);
  const rubyRoot = path.join(root, "ruby");
  const gemsDir = path.join(root, "gems");
  const licensesDir = path.join(root, "LICENSES");
  const gemRoot = path.join(gemsDir, "gems", "example-1.0.0");
  mkdirSync(rubyRoot, { recursive: true });
  mkdirSync(gemRoot, { recursive: true });
  for (const name of ["COPYING", "BSDL", "LEGAL", "NOTICE"])
    writeFileSync(path.join(rubyRoot, name), Buffer.from(`Ruby ${name}\r\n\u00a9 owner\r\n`));
  for (const name of ["LICENSE-APACHE", "LICENSE-MIT", "NOTICE", "ThirdPartyNotices.txt"])
    writeFileSync(path.join(gemRoot, name), Buffer.from(`Gem ${name}\r\n\u00a9 owner\r\n`));
  mkdirSync(path.join(gemRoot, "LICENSE-directory"));
  writeFileSync(path.join(gemRoot, "README.md"), "unrelated documentation");
  const inventory = collectLicenses(gemsDir, licensesDir, rubyRoot);
  for (const sourcePath of [...inventory.ruby.licenseFiles, ...inventory.gems[0].licenseFiles])
    assert.deepEqual(
      readFileSync(path.join(root, sourcePath)),
      readFileSync(path.join(licensesDir, sourcePath)),
    );
  assert.deepEqual(inventory.ruby.licenseFiles, [
    "ruby/BSDL",
    "ruby/COPYING",
    "ruby/LEGAL",
    "ruby/NOTICE",
  ]);
  assert.equal(inventory.gems[0].licenseFiles.length, 4);
  assert.equal(inventory.gems[0].missingLicenseText, false);
  assert.deepEqual(
    readFileSync(path.join(licensesDir, "ruby.txt")),
    readFileSync(path.join(rubyRoot, "COPYING")),
  );
  assert.deepEqual(
    readFileSync(path.join(licensesDir, "example-1.0.0.txt")),
    readFileSync(path.join(gemRoot, "LICENSE-APACHE")),
  );
  assert.deepEqual(
    JSON.parse(readFileSync(path.join(licensesDir, "inventory.json"), "utf8")),
    inventory,
  );
});

test("inventories bundled Ruby gems and missing default-gem text without executing gemspecs", (t) => {
  const root = fixture(t);
  const rubyRoot = path.join(root, "ruby");
  const bundled = path.join(rubyRoot, "lib", "ruby", "gems", "3.3.0");
  const installed = path.join(bundled, "gems", "json-2.9.1");
  const defaults = path.join(bundled, "specifications", "default");
  mkdirSync(installed, { recursive: true });
  mkdirSync(defaults, { recursive: true });
  writeFileSync(path.join(installed, "LICENSE"), "JSON license\n");
  writeFileSync(path.join(defaults, "json-2.9.1.gemspec"), "raise 'must never execute'\n");
  writeFileSync(path.join(defaults, "csv-3.2.8.gemspec"), "raise 'must never execute'\n");
  const licensesDir = path.join(root, "LICENSES");
  const first = collectLicenses(path.join(root, "gems"), licensesDir, rubyRoot);
  assert.equal(first.ruby.missingLicenseText, true);
  assert.deepEqual(
    first.gems.map(({ name, missingLicenseText }) => ({ name, missingLicenseText })),
    [
      { name: "csv-3.2.8", missingLicenseText: true },
      { name: "json-2.9.1", missingLicenseText: false },
    ],
  );
  assert.equal(first.gems[1].origin, "ruby-gems");
  assert.equal(
    readFileSync(path.join(licensesDir, first.gems[1].licenseFiles[0]), "utf8"),
    "JSON license\n",
  );
  const bytes = readFileSync(path.join(licensesDir, "inventory.json"));
  collectLicenses(path.join(root, "gems"), licensesDir, rubyRoot);
  assert.deepEqual(readFileSync(path.join(licensesDir, "inventory.json")), bytes);
  assert.equal(existsSync(path.join(licensesDir, "csv-3.2.8.txt")), false);
});

test("records a NOTICE-only gem as missing license text", (t) => {
  const root = fixture(t);
  const gemsDir = path.join(root, "gems");
  const installed = path.join(gemsDir, "gems", "notice-only-1.0.0");
  mkdirSync(installed, { recursive: true });
  writeFileSync(path.join(installed, "NOTICE"), "Attribution notice\n");
  const inventory = collectLicenses(gemsDir, path.join(root, "LICENSES"), path.join(root, "ruby"));
  assert.equal(inventory.gems[0].missingLicenseText, true);
  assert.deepEqual(inventory.gems[0].licenseFiles, ["gems/gems/notice-only-1.0.0/NOTICE"]);
});

test("retains prefixed license names and nested vendor notices without mixing Ruby owners", (t) => {
  const root = fixture(t);
  const rubyRoot = path.join(root, "ruby");
  const gemsDir = path.join(root, "gems");
  const licensesDir = path.join(root, "LICENSES");
  const installed = path.join(gemsDir, "gems", "terminal-notifier-3.1.0");
  const nested = path.join(installed, "vendor", "terminal-notifier");
  const bundled = path.join(rubyRoot, "lib", "ruby", "gems", "3.3.0", "gems", "prefixed-1.0.0");
  mkdirSync(nested, { recursive: true });
  mkdirSync(bundled, { recursive: true });
  writeFileSync(path.join(rubyRoot, "COPYING"), "Ruby terms\n");
  const text = Buffer.from("MIT upstream terms\r\nCopyright fixture\r\n");
  writeFileSync(path.join(nested, "LICENSE.md"), text);
  writeFileSync(path.join(nested, "NOTICE"), "vendor notice\n");
  writeFileSync(path.join(bundled, "MIT-LICENSE.txt"), text);
  writeFileSync(path.join(bundled, "APACHE-LICENSE"), "Apache upstream terms\n");
  const inventory = collectLicenses(gemsDir, licensesDir, rubyRoot);
  assert.deepEqual(inventory.ruby.licenseFiles, ["ruby/COPYING"]);
  const [fastlane, ruby] = inventory.gems;
  assert.equal(fastlane.missingLicenseText, false);
  assert.equal(ruby.missingLicenseText, false);
  assert.deepEqual(fastlane.licenseFiles, [
    "gems/gems/terminal-notifier-3.1.0/vendor/terminal-notifier/LICENSE.md",
    "gems/gems/terminal-notifier-3.1.0/vendor/terminal-notifier/NOTICE",
  ]);
  assert.deepEqual(ruby.licenseFiles, [
    "ruby/lib/ruby/gems/3.3.0/gems/prefixed-1.0.0/APACHE-LICENSE",
    "ruby/lib/ruby/gems/3.3.0/gems/prefixed-1.0.0/MIT-LICENSE.txt",
  ]);
  assert.deepEqual(readFileSync(path.join(licensesDir, fastlane.licenseFiles[0])), text);
  assert.deepEqual(readFileSync(path.join(licensesDir, ruby.licenseFiles[1])), text);
  assert.deepEqual(readFileSync(path.join(licensesDir, "terminal-notifier-3.1.0.txt")), text);
});

test("nested NOTICE-only text cannot satisfy missing-license coverage", (t) => {
  const root = fixture(t);
  const gemsDir = path.join(root, "gems");
  const installed = path.join(gemsDir, "gems", "notice-only-1.0.0", "vendor");
  mkdirSync(installed, { recursive: true });
  writeFileSync(path.join(installed, "NOTICE"), "attribution only\n");
  const inventory = collectLicenses(gemsDir, path.join(root, "LICENSES"), path.join(root, "ruby"));
  assert.equal(inventory.gems[0].missingLicenseText, true);
  assert.deepEqual(inventory.gems[0].licenseFiles, ["gems/gems/notice-only-1.0.0/vendor/NOTICE"]);
});

test("license collection refuses a linked vendor directory before reading its notices", (t) => {
  const root = fixture(t);
  const gemsDir = path.join(root, "gems");
  const installed = path.join(gemsDir, "gems", "linked-1.0.0");
  const external = path.join(root, "outside");
  mkdirSync(installed, { recursive: true });
  mkdirSync(external);
  const text = "outside terms must remain unchanged\n";
  writeFileSync(path.join(external, "LICENSE"), text);
  symlinkSync(external, path.join(installed, "vendor"), "junction");
  assert.throws(
    () => collectLicenses(gemsDir, path.join(root, "LICENSES"), path.join(root, "ruby")),
    /symlink/,
  );
  assert.equal(readFileSync(path.join(external, "LICENSE"), "utf8"), text);
});

function notificationFixture(t, version = "3.1.0") {
  const root = fixture(t);
  const gemsDir = path.join(root, "gems");
  const gemRoot = path.join(gemsDir, "gems", `terminal-notifier-${version}`);
  const targets = [
    path.join(
      gemRoot,
      "vendor/terminal-notifier/terminal-notifier.app/Contents/Resources/Terminal.icns",
    ),
  ];
  for (const target of targets) {
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, Buffer.alloc(369386, 1));
  }
  return { root, gemsDir, gemRoot, targets };
}

test(
  "notification artwork refuses unknown original image bytes without changing the file",
  {
    todo: "assets/icon.png keeps the inherited size until the Amble icon asset is ported (rename worker)",
  },
  (t) => {
    const { gemsDir, targets, gemRoot } = notificationFixture(t);
    const before = targets.map((target) => readFileSync(target));
    assert.throws(
      () => rebrandTerminalNotifierIcons(gemsDir, new URL("../assets/icon.icns", import.meta.url)),
      /image bytes are not reviewed/,
    );
    for (let index = 0; index < targets.length; index++)
      assert.deepEqual(readFileSync(targets[index]), before[index]);
    assert.equal(existsSync(path.join(gemRoot, "NOTICE-AMBLE-ICON.txt")), false);
  },
);

test("notification artwork refuses an unreviewed gem version before changing images", (t) => {
  const { gemsDir, targets } = notificationFixture(t, "2.0.0");
  const before = targets.map((target) => readFileSync(target));
  assert.throws(
    () => rebrandTerminalNotifierIcons(gemsDir, new URL("../assets/icon.icns", import.meta.url)),
    /version is not reviewed/,
  );
  for (let index = 0; index < targets.length; index++)
    assert.deepEqual(readFileSync(targets[index]), before[index]);
});

test("notification artwork refuses linked gem sources without following them", (t) => {
  const root = fixture(t);
  const gemsDir = path.join(root, "gems");
  const external = path.join(root, "outside");
  mkdirSync(path.join(external, "gems"), { recursive: true });
  symlinkSync(external, gemsDir, "junction");
  assert.throws(
    () => rebrandTerminalNotifierIcons(gemsDir, new URL("../assets/icon.icns", import.meta.url)),
    /ordinary gem directories/,
  );
  assert.deepEqual(
    readFileSync(new URL("../assets/icon.icns", import.meta.url)).subarray(0, 4),
    Buffer.from("icns"),
  );
});

test("notification artwork leaves a toolchain without terminal-notifier unchanged", (t) => {
  const root = fixture(t);
  const gemsDir = path.join(root, "gems");
  mkdirSync(path.join(gemsDir, "gems"), { recursive: true });
  assert.equal(rebrandTerminalNotifierIcons(gemsDir, path.join(root, "absent-icon")), null);
});

test("vendoring retains source README bytes while clearing stale generated output", (t) => {
  const root = fixture(t);
  const source = Buffer.from("Tracked source\r\n? Amble\r\n");
  writeFileSync(path.join(root, "README.md"), source);
  mkdirSync(path.join(root, "ruby"));
  writeFileSync(path.join(root, "ruby", "old-binary"), "stale");
  resetVendorOutput(root);
  assert.deepEqual(readFileSync(path.join(root, "README.md")), source);
  assert.equal(existsSync(path.join(root, "ruby")), false);
});

test("load-relative RubyGems launcher uses the bundled Ruby and retains its Ruby body", (t) => {
  const root = fixture(t);
  const body = 'require "rubygems"\nputs ARGV.inspect\n';
  const original =
    '#!/bin/sh\n# -*- ruby -*-\n_=_\\\n=begin\nbindir="${0%/*}"\nexec "$bindir/ruby" "-x" "$0" "$@"\n=end\n#!/original/build/bin/ruby\n' +
    body;
  const stub = path.join(root, "fastlane");
  writeFileSync(stub, original);
  normalizeBinstub(root);
  const result = readFileSync(stub, "utf8");
  assert.ok(result.includes('exec "$bindir/../ruby/bin/ruby" "-x" "$0" "$@"'));
  assert.ok(result.endsWith(body));
  assert.equal(
    result
      .replace("$bindir/../ruby/bin/ruby", "$bindir/ruby")
      .replace("#!/usr/bin/env ruby", "#!/original/build/bin/ruby"),
    original,
  );
  normalizeBinstub(root);
  assert.equal(readFileSync(stub, "utf8"), result);
});

test("unrecognized shell launchers fail without rewriting their contents", (t) => {
  const root = fixture(t);
  const original = "#!/bin/sh\nexec unexpected-command\n";
  const stub = path.join(root, "fastlane");
  writeFileSync(stub, original);
  assert.throws(() => normalizeBinstub(root), /unrecognized/);
  assert.equal(readFileSync(stub, "utf8"), original);
});

test("mixed and duplicate shell launcher lines are refused without changes", (t) => {
  const root = fixture(t);
  const prefix = '#!/bin/sh\n# -*- ruby -*-\n_=_\\\n=begin\nbindir="${0%/*}"\n';
  const original = 'exec "$bindir/ruby" "-x" "$0" "$@"';
  const bundled = 'exec "$bindir/../ruby/bin/ruby" "-x" "$0" "$@"';
  const stub = path.join(root, "fastlane");
  for (const commands of [
    [original, bundled],
    [original, original],
    [bundled, bundled],
  ]) {
    const source = `${prefix}${commands.join("\n")}\n=end\n#!/original/bin/ruby\nputs ARGV\n`;
    writeFileSync(stub, source);
    assert.throws(() => normalizeBinstub(root), /unrecognized/);
    assert.equal(readFileSync(stub, "utf8"), source);
  }
});

test("a launcher string in the Ruby body cannot approve an unknown shell wrapper", (t) => {
  const root = fixture(t);
  const source =
    '#!/bin/sh\nexec unexpected-command\n=end\n#!/original/bin/ruby\nputs \'exec "$bindir/ruby" "-x" "$0" "$@"\'\n';
  const stub = path.join(root, "fastlane");
  writeFileSync(stub, source);
  assert.throws(() => normalizeBinstub(root), /unrecognized/);
  assert.equal(readFileSync(stub, "utf8"), source);
});

test("valid launcher normalization preserves opaque Ruby body bytes and commands", (t) => {
  const root = fixture(t);
  const prefix = '#!/bin/sh\n# -*- ruby -*-\n_=_\\\n=begin\nbindir="${0%/*}"\n';
  const body = Buffer.concat([
    Buffer.from('puts \'exec "$bindir/ruby" "-x" "$0" "$@"\'\n'),
    Buffer.from([0xff, 0x0a]),
  ]);
  const stub = path.join(root, "fastlane");
  writeFileSync(
    stub,
    Buffer.concat([
      Buffer.from(`${prefix}exec "$bindir/ruby" "-x" "$0" "$@"\n=end\n#!/original/bin/ruby\n`),
      body,
    ]),
  );
  normalizeBinstub(root);
  const expected = Buffer.concat([
    Buffer.from(
      `${prefix}exec "$bindir/../ruby/bin/ruby" "-x" "$0" "$@"\n=end\n#!/usr/bin/env ruby\n`,
    ),
    body,
  ]);
  assert.deepEqual(readFileSync(stub), expected);
  normalizeBinstub(root);
  assert.deepEqual(readFileSync(stub), expected);
});

test("Ruby library links become independent ordinary files with the same bytes", (t) => {
  const root = fixture(t);
  const source = path.join(root, "source");
  const output = path.join(root, "output");
  mkdirSync(path.join(source, "lib"), { recursive: true });
  const bytes = Buffer.from("qualified library bytes");
  writeFileSync(path.join(source, "lib", "libruby.so.3"), bytes);
  symlinkSync("libruby.so.3", path.join(source, "lib", "libruby.so"));
  copyRubyTree(source, output);
  assert.equal(lstatSync(path.join(output, "lib", "libruby.so")).isSymbolicLink(), false);
  assert.deepEqual(readFileSync(path.join(output, "lib", "libruby.so")), bytes);
  writeFileSync(path.join(source, "lib", "libruby.so.3"), "later change");
  assert.deepEqual(readFileSync(path.join(output, "lib", "libruby.so")), bytes);
});

test("Ruby copy refuses external and cyclic links", (t) => {
  const root = fixture(t);
  const source = path.join(root, "source");
  mkdirSync(source);
  writeFileSync(path.join(root, "outside"), "unapproved");
  symlinkSync("../outside", path.join(source, "external"));
  assert.throws(() => copyRubyTree(source, path.join(root, "output")), /escapes/);
  rmSync(path.join(source, "external"));
  symlinkSync(".", path.join(source, "cycle"), "dir");
  assert.throws(() => copyRubyTree(source, path.join(root, "cycle-output")), /cyclic/);
  assert.throws(() => copyRubyTree(source, path.join(source, "inside")), /outside/);
});
