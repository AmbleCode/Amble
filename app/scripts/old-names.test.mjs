import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { checkOldNames, findOldNames, readPolicy, removalDeadline } from "./old-names.mjs";

const version = JSON.parse(
  readFileSync(new URL("../packages/app/amble-version.json", import.meta.url), "utf8"),
).version;

test("the tree follows the earlier-name policy today", () => {
  const problems = checkOldNames({
    policy: readPolicy(),
    names: findOldNames(),
    today: new Date(),
    version,
  });
  assert.deepEqual(problems, []);
});

const policy = {
  release: "0.2.10",
  storesLiveOn: "2027-01-10",
  windowDays: 30,
  permanent: [{ pattern: "^PASEO-LICENSE$", reason: "licence" }],
  expiring: [{ pattern: "^LYRE_" }],
  names: ["LYRE_HOME", "resolvePaseoHome"],
};
const check = (overrides) =>
  checkOldNames({
    policy,
    names: ["LYRE_HOME", "PASEO-LICENSE", "resolvePaseoHome"],
    today: new Date("2027-01-20T00:00:00Z"),
    version: "0.2.11",
    ...overrides,
  });

test("a new earlier name fails at once", () => {
  assert.match(check({ names: ["lyre_new_setting"] })[0], /lyre_new_setting/);
});

test("listed names pass inside the window and fail once it ends", () => {
  assert.equal(removalDeadline(policy).toISOString().slice(0, 10), "2027-02-09");
  assert.deepEqual(check(), []);
  const late = check({ today: new Date("2027-02-09T00:00:00Z") });
  assert.match(late[0], /LYRE_HOME/);
  assert.doesNotMatch(late[0], /PASEO-LICENSE|resolvePaseoHome/);
});

test("the day both phone stores were live must be recorded once the version moves past it", () => {
  const unreleased = { ...policy, storesLiveOn: null };
  assert.deepEqual(check({ policy: unreleased, version: "0.2.10" }), []);
  assert.match(check({ policy: unreleased })[0], /storesLiveOn/);
});
