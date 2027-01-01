import assert from "node:assert/strict";
import test from "node:test";

import { withAmbleLabelNames } from "./amble-label-names.mjs";
import { checkOldNames } from "./old-names.mjs";

test("upstream label keys arrive under their Amble names", () => {
  assert.equal(
    withAmbleLabelNames('labels["paseo.parent-agent-id"]; `paseo.open-agent-tab.${id}`'),
    'labels["amble.parent-agent-id"]; `amble.open-agent-tab.${id}`',
  );
});

test("message types that share a prefix are left alone", () => {
  const code = 'type: "lyre.routing.list.get.request"';
  assert.equal(withAmbleLabelNames(code), code);
});

test("a new earlier label fails the name policy", () => {
  const problems = checkOldNames({
    policy: { release: "0.2.10", storesLiveOn: null, permanent: [], expiring: [], names: [] },
    names: ["paseo.brand-new-label"],
    today: new Date("2027-01-01T00:00:00Z"),
    version: "0.2.10",
  });
  assert.match(problems[0], /paseo\.brand-new-label/);
});
