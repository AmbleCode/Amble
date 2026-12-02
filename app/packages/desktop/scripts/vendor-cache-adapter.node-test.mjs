import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, symlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { validateExactCacheRecipe } from "./vendor-fastlane.mjs";
const hash = (s) => createHash("sha256").update(s).digest("hex");
const root = mkdtempSync(join(tmpdir(), "amble-cache-adapter-test-"));
const lock = join(root, "lock.json");
const helper = join(root, "helper.rb");
const body = JSON.stringify({ rubyVersion: "3.3.12", fastlaneVersion: "2.242.0" });
writeFileSync(lock, body);
writeFileSync(helper, "# inert synthetic helper fixture\n");
const recipe = {
  lock,
  sha256: hash(body),
  cache: root,
  metadata: root,
  helper,
  helperSha256: hash("# inert synthetic helper fixture\n"),
  childHome: join(root, "home"),
};
const args = {
  recipe,
  providedRubyDir: join(root, "ruby"),
  config: { rubyVersion: "3.3.12", fastlaneVersion: "2.242.0" },
  requireCache: true,
};
try {
  await test("matching explicit recipe accepted without staging/commands", () =>
    assert.doesNotThrow(() => validateExactCacheRecipe(args)));
  await test("required cache cannot use normal remote resolver", () =>
    assert.throws(
      () => validateExactCacheRecipe({ ...args, recipe: null }),
      /remote resolution forbidden/,
    ));
  await test("relative child home is refused", () =>
    assert.throws(
      () => validateExactCacheRecipe({ ...args, recipe: { ...recipe, childHome: "relative" } }),
      /fresh absolute/,
    ));
  await test("existing child home is refused before Ruby startup", () =>
    assert.throws(
      () => validateExactCacheRecipe({ ...args, recipe: { ...recipe, childHome: root } }),
      /fresh absolute/,
    ));
  await test("provided Ruby is mandatory", () =>
    assert.throws(
      () => validateExactCacheRecipe({ ...args, providedRubyDir: null }),
      /provided Ruby/,
    ));
  await test("missing explicit cache field refused", () =>
    assert.throws(
      () => validateExactCacheRecipe({ ...args, recipe: { ...recipe, cache: null } }),
      /every explicit/,
    ));
  await test("lock mismatch refused", () =>
    assert.throws(
      () => validateExactCacheRecipe({ ...args, recipe: { ...recipe, sha256: "0".repeat(64) } }),
      /hash\/version/,
    ));
  await test("selected product configuration drift refused", () =>
    assert.throws(
      () =>
        validateExactCacheRecipe({
          ...args,
          config: { ...args.config, fastlaneVersion: "2.241.3" },
        }),
      /hash\/version/,
    ));
  await test("helper mismatch refused", () =>
    assert.throws(
      () =>
        validateExactCacheRecipe({ ...args, recipe: { ...recipe, helperSha256: "0".repeat(64) } }),
      /helper hash/,
    ));
  await test("linked control refused", () => {
    const link = join(root, "linked.rb");
    symlinkSync(helper, link);
    assert.throws(
      () => validateExactCacheRecipe({ ...args, recipe: { ...recipe, helper: link } }),
      /ordinary files/,
    );
  });
} finally {
  rmSync(root, { recursive: true });
}
