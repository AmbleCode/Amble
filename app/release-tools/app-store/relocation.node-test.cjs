const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");

test("Android publishing cannot implicitly load the retained iOS review lane", () => {
  const project = path.resolve(__dirname, "../../packages/app");
  for (const file of ["Fastfile", "Pluginfile", "fastlane/Fastfile", "fastlane/Pluginfile"]) {
    assert.equal(existsSync(path.join(project, file)), false, `${file} blocks curated Publish`);
  }
});

test("the separate App Store review entry retains its identity and release behavior", () => {
  const lane = readFileSync(path.join(__dirname, "fastlane/Fastfile"), "utf8");
  const identity = readFileSync(path.join(__dirname, "fastlane/Appfile"), "utf8");
  assert.match(lane, /lane :submit_review do/);
  assert.match(lane, /submit_for_review: true/);
  assert.match(lane, /automatic_release: true/);
  assert.match(identity, /app_identifier\("net\.lyrestudio\.amble"\)/);
  assert.match(
    readFileSync(path.join(__dirname, "README.md"), "utf8"),
    /fastlane ios submit_review/,
  );
});
