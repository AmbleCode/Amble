import assert from "node:assert/strict";
import {
  cpSync,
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
import test from "node:test";
import { fileURLToPath } from "node:url";
import { readRubyLicenseNotices } from "./ruby-license-notices.mjs";
import { collectLicenses } from "./vendor-fastlane.mjs";

const policyRoot = fileURLToPath(
  new URL("./fastlane-policies/ruby-3.3.12-fastlane-2.242.0/ruby-notices/", import.meta.url),
);
const rubyExecutable =
  process.env.AMBLE_TEST_RUBY ??
  (process.platform === "win32" ? "C:/Ruby33-x64/bin/ruby.exe" : "ruby");
const read = (root, version, source = policyRoot) =>
  readRubyLicenseNotices(root, version, source, rubyExecutable);

function fixture(t, key = "abbrev-0.1.2") {
  const root = mkdtempSync(path.join(tmpdir(), "amble-ruby-notices-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const ruby = path.join(root, "ruby");
  const specs = path.join(ruby, "lib/ruby/gems/3.3.0/specifications/default");
  mkdirSync(specs, { recursive: true });
  const [name, version] = key.split(/-(?=\d)/);
  const spec = path.join(specs, key + ".gemspec");
  writeFileSync(
    spec,
    `s.name = "${name}".freeze\ns.version = "${version}"\ns.licenses = ["Ruby".freeze, "BSD-2-Clause".freeze]\n`,
  );
  return { root, ruby, specs, spec };
}

test("exact pinned notices accompany a default gem without changing its runtime tree", (t) => {
  const f = fixture(t);
  const before = readFileSync(f.spec);
  const recovery = read(f.ruby, "3.3.12");
  const inventory = collectLicenses(
    path.join(f.root, "gems"),
    path.join(f.root, "LICENSES"),
    f.ruby,
    recovery,
  );
  assert.equal(inventory.ruby.missingLicenseText, false);
  assert.equal(inventory.gems[0].missingLicenseText, false);
  assert.ok(inventory.gems[0].noticeMapping.archiveSha256);
  assert.deepEqual(readFileSync(f.spec), before);
  assert.equal(
    lstatSync(path.join(f.ruby, "lib/ruby/gems/3.3.0/gems"), { throwIfNoEntry: false }),
    undefined,
  );
  for (const item of recovery.core)
    assert.deepEqual(
      readFileSync(path.join(f.root, "LICENSES/ruby-source", item.name)),
      item.bytes,
    );
});

test("wrong Ruby version and changed gem identity/license remain denied", (t) => {
  const f = fixture(t);
  assert.throws(() => read(f.ruby, "3.3.6"), /policy\/version/);
  for (const change of [
    's.name = "other"',
    's.version = "other"',
    's.licenses = ["unreviewed"]',
    "s.licenses = dynamic_license()",
    "s.name = dynamic_name()",
    "s.version = dynamic_version()",
  ]) {
    writeFileSync(
      f.spec,
      `s.name = "abbrev"\ns.version = "0.1.2"\ns.licenses = ["Ruby", "BSD-2-Clause"]\n${change}\n`,
    );
    assert.throws(() => read(f.ruby, "3.3.12"), /identity\/license/);
  }
});

test("altered approval data or license asset cannot be used", (t) => {
  const f = fixture(t);
  const copy = path.join(f.root, "policy");
  cpSync(policyRoot, copy, { recursive: true });
  const p = path.join(copy, "policy.json");
  const bytes = readFileSync(p);
  const policy = JSON.parse(bytes);
  policy.gems[0].version = "unreviewed";
  writeFileSync(p, JSON.stringify(policy));
  assert.throws(() => read(f.ruby, "3.3.12", copy), /policy\/version/);
  writeFileSync(p, bytes);
  writeFileSync(path.join(copy, policy.core[0].file), "changed text");
  assert.throws(() => read(f.ruby, "3.3.12", copy), /asset changed/);
});

test("linked gem specs and linked notice roots are denied", (t) => {
  const f = fixture(t);
  const original = readFileSync(f.spec);
  const outside = path.join(f.root, "outside.gemspec");
  writeFileSync(outside, original);
  rmSync(f.spec);
  symlinkSync(outside, f.spec);
  assert.throws(() => read(f.ruby, "3.3.12"), /Linked/);
  const linked = path.join(f.root, "linked-policy");
  symlinkSync(policyRoot, linked, "dir");
  assert.throws(() => read(f.ruby, "3.3.12", linked), /Linked/);
});

test("an unknown gem without license text cannot obtain a generic recovery", (t) => {
  const f = fixture(t, "unknown-1.0.0");
  const recovery = read(f.ruby, "3.3.12");
  assert.equal(recovery.gems.size, 0);
  assert.throws(
    () =>
      collectLicenses(path.join(f.root, "gems"), path.join(f.root, "LICENSES"), f.ruby, recovery),
    /remains unreviewed/,
  );
});

test("a libyaml notice alone does not establish Ruby core license coverage", (t) => {
  const f = fixture(t);
  writeFileSync(path.join(f.ruby, "LIBYAML-LICENSE.txt"), "libyaml terms");
  const inventory = collectLicenses(
    path.join(f.root, "gems"),
    path.join(f.root, "LICENSES"),
    f.ruby,
  );
  assert.equal(inventory.ruby.missingLicenseText, true);
});

test("real Ruby parsing denies Java, dynamic, duplicate and comment-only metadata", (t) => {
  const f = fixture(t);
  const original = readFileSync(f.spec, "utf8");
  for (const tail of [
    's.platform = "java"',
    "s.platform = compute_platform()",
    's.platform = "ruby"\ns.platform = "ruby"',
    "s.licenses = compute_license()",
    's.license = "unreviewed"',
  ]) {
    writeFileSync(f.spec, original + tail + "\n");
    assert.throws(() => read(f.ruby, "3.3.12"), /identity\/license\/platform/);
  }
  writeFileSync(
    f.spec,
    original
      .split("\n")
      .map((line) => "# " + line)
      .join("\n"),
  );
  assert.throws(() => read(f.ruby, "3.3.12"), /identity\/license\/platform/);
  writeFileSync(f.spec, "=begin\n" + original + "=end\n");
  assert.throws(() => read(f.ruby, "3.3.12"), /identity\/license\/platform/);
  for (const platform of ["", 's.platform = "ruby"', "s.platform = Gem::Platform::RUBY"]) {
    writeFileSync(f.spec, '# s.name = "not-an-assignment"\n' + original + platform + "\n");
    assert.equal(read(f.ruby, "3.3.12").gems.size, 1);
  }
});

test("conditional and expression tails cannot approve a static metadata value", (t) => {
  const f = fixture(t);
  const original = readFileSync(f.spec, "utf8");
  for (const replacement of [
    's.name = "abbrev" if false',
    's.name = "abbrev" || compute_name()',
    's.name = "abbrev".freeze(compute_name())',
    'other.name = "abbrev"',
    'false && (s.name = "abbrev")',
    'true || (s.name = "abbrev")',
    'defined?(s.name = "abbrev")',
    'proc { s.name = "abbrev" }',
    'def set_metadata; s.name = "abbrev"; end',
    'while false; s.name = "abbrev"; end',
  ]) {
    writeFileSync(f.spec, original.replace('s.name = "abbrev".freeze', replacement));
    assert.throws(() => read(f.ruby, "3.3.12"), /identity\/license\/platform/);
  }
});

test("gemspec code and ambient Ruby options are never executed by data parsing", (t) => {
  const f = fixture(t);
  writeFileSync(f.spec, readFileSync(f.spec, "utf8") + '\nraise "must never execute"\n');
  const previous = process.env.RUBYOPT;
  process.env.RUBYOPT = "-rdoes_not_exist_amble_fixture";
  try {
    assert.equal(read(f.ruby, "3.3.12").gems.size, 1);
  } finally {
    if (previous === undefined) delete process.env.RUBYOPT;
    else process.env.RUBYOPT = previous;
  }
});
