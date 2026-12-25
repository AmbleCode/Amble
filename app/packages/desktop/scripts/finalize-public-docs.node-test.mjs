import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  copyFileSync,
  existsSync,
  unlinkSync,
  symlinkSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import {
  loadPublicDocPolicy,
  finalizePublicDocs,
  transformPublicExample,
} from "./finalize-public-docs.mjs";
import { collectLicenses } from "./vendor-fastlane.mjs";
import { auditReleasePayload } from "../../../../scripts/audit-release-payload.mjs";
const here = dirname(fileURLToPath(import.meta.url));
const original = join(here, "fastlane-policies/ruby-3.3.12-fastlane-2.242.0"),
  prefixDir = original;
const donor = process.env.AMBLE_FASTLANE_POLICY_FIXTURE_ROOT;
assert(
  donor,
  "AMBLE_FASTLANE_POLICY_FIXTURE_ROOT must identify original locked public documents/notices",
);
const omission = JSON.parse(readFileSync(join(original, "exact-omissions.json"))),
  prefix = JSON.parse(readFileSync(join(prefixDir, "public-example-prefix-proposal.json")));
const sha = (b) => createHash("sha256").update(b).digest("hex");
function fixture() {
  const root = mkdtempSync(join(tmpdir(), "amble-c2-fixture-")),
    policyDir = join(root, "policy"),
    payload = join(root, "toolchain/fastlane");
  mkdirSync(policyDir);
  mkdirSync(payload, { recursive: true });
  for (const name of ["exact-omissions.json", "NOTICE-example-attributions.txt"])
    copyFileSync(join(original, name), join(policyDir, name));
  copyFileSync(
    join(prefixDir, "public-example-prefix-proposal.json"),
    join(policyDir, "public-example-prefix-proposal.json"),
  );
  for (const row of [...omission.rows, ...prefix.protectedLicenseEvidence]) {
    const file = join(payload, row.path);
    mkdirSync(dirname(file), { recursive: true });
    copyFileSync(join(donor, row.path), file);
  }
  const policy = loadPublicDocPolicy(policyDir),
    events = [];
  const args = {
    payloadRoot: payload,
    policy,
    collect: () => {
      events.push("collect");
      collectLicenses(join(payload, "gems"), join(payload, "LICENSES"), join(payload, "ruby"));
    },
    scan: () => {
      events.push("scan");
      return auditReleasePayload(dirname(payload)).findings;
    },
  };
  return { root, policyDir, payload, policy, args, events };
}
async function check(name, fn) {
  await test(name, () => {
    const f = fixture();
    try {
      fn(f);
    } finally {
      rmSync(f.root, { recursive: true, force: true });
    }
  });
}
function intact(f) {
  assert(existsSync(join(f.payload, omission.rows[0].path)));
  assert(!existsSync(join(f.payload, omission.noticeAddition.path)));
  assert.deepEqual(f.events, []);
}
await check(
  "actual composition omits original eight first, transforms exactly three and runs full collector then full scanner",
  (f) => {
    assert.deepEqual(finalizePublicDocs(f.args), {
      omitted: 8,
      transformed: 3,
      preservedLicenses: 7,
      addedNotice: 1,
    });
    assert.deepEqual(f.events, ["collect", "scan"]);
    for (const row of omission.rows)
      assert.equal(existsSync(join(f.payload, row.path)), row.disposition === "KEEP");
    for (const row of prefix.rows) {
      const b = readFileSync(join(f.payload, row.path));
      assert.equal(b.length, row.afterBytes);
      assert.equal(sha(b), row.afterSha256);
    }
    for (const row of [...prefix.protectedLicenseEvidence, omission.noticeAddition])
      for (const dir of [f.payload, join(f.payload, "LICENSES")])
        assert.equal(sha(readFileSync(join(dir, row.path))), row.sha256);
    const inv = JSON.parse(readFileSync(join(f.payload, "LICENSES/inventory.json")));
    assert.equal(inv.gems.length, 6);
    assert(inv.gems.every((r) => !r.missingLicenseText));
  },
);
await check("mutated original omission policy refuses before writes", (f) => {
  f.policy.omissionBytes = Buffer.concat([f.policy.omissionBytes, Buffer.from(" ")]);
  assert.throws(() => finalizePublicDocs(f.args), /OMISSION_POLICY_HASH/);
  intact(f);
});
await check("caller cannot drop the seventh license from pinned prefix policy", (f) => {
  const p = JSON.parse(f.policy.prefixBytes);
  p.protectedLicenseEvidence.pop();
  f.policy.prefixBytes = Buffer.from(JSON.stringify(p));
  assert.throws(() => finalizePublicDocs(f.args), /PREFIX_POLICY_HASH/);
  intact(f);
});
await check("altered license bytes refuse before omissions/substitutions", (f) => {
  writeFileSync(join(f.payload, prefix.protectedLicenseEvidence[6].path), "changed");
  assert.throws(() => finalizePublicDocs(f.args), /FILE_SIZE|FILE_HASH/);
  intact(f);
});
await check("linked license source refuses before any writes", (f) => {
  const file = join(f.payload, prefix.protectedLicenseEvidence[0].path);
  unlinkSync(file);
  symlinkSync(join(donor, prefix.protectedLicenseEvidence[0].path), file);
  assert.throws(() => finalizePublicDocs(f.args), /LINKED_PATH/);
  intact(f);
});
await check(
  "already transformed KEEP input refuses; omission helper requires original inputs",
  (f) => {
    const row = prefix.rows[0];
    writeFileSync(
      join(f.payload, row.path),
      transformPublicExample(readFileSync(join(f.payload, row.path)), row),
    );
    assert.throws(() => finalizePublicDocs(f.args), /BEFORE_SIZE|BEFORE_HASH/);
    intact(f);
  },
);
await check("literal replacement count mismatch is denied", (f) => {
  const row = structuredClone(prefix.rows[0]);
  row.literalRules[0].expectedOccurrences++;
  assert.throws(
    () => transformPublicExample(readFileSync(join(f.payload, row.path)), row),
    /LITERAL_COUNT/,
  );
  intact(f);
});
await check("after-size drift is denied", (f) => {
  const row = { ...prefix.rows[0], afterBytes: 1 };
  assert.throws(
    () => transformPublicExample(readFileSync(join(f.payload, row.path)), row),
    /AFTER_SIZE/,
  );
  intact(f);
});
await check("after-hash drift is denied", (f) => {
  const row = { ...prefix.rows[0], afterSha256: "0".repeat(64) };
  assert.throws(
    () => transformPublicExample(readFileSync(join(f.payload, row.path)), row),
    /AFTER_HASH/,
  );
  intact(f);
});
await check("debug acknowledgement hash is mandatory and byte preserved", (f) => {
  const row = structuredClone(prefix.rows[2]);
  row.acknowledgement.sha256 = "0".repeat(64);
  assert.throws(
    () => transformPublicExample(readFileSync(join(f.payload, row.path)), row),
    /ACK_HASH/,
  );
  intact(f);
});
await check("notice mismatch refuses before removal or prefix writes", (f) => {
  f.policy.noticeBytes = Buffer.from("changed");
  assert.throws(() => finalizePublicDocs(f.args), /ADDED_NOTICE_HASH/);
  intact(f);
});
await check("policy directory with changed prefix bytes cannot be loaded", (f) => {
  writeFileSync(join(f.policyDir, "public-example-prefix-proposal.json"), "{}");
  assert.throws(() => loadPublicDocPolicy(f.policyDir), /PREFIX_POLICY_HASH/);
  intact(f);
});
await check("collected added notice is rechecked rather than trusted", (f) => {
  const collect = f.args.collect;
  f.args.collect = () => {
    collect();
    writeFileSync(join(f.payload, "LICENSES", omission.noticeAddition.path), "changed");
  };
  assert.throws(() => finalizePublicDocs(f.args), /FILE_SIZE|FILE_HASH/);
  assert.deepEqual(f.events, ["collect"]);
});
await check(
  "unchanged full scanner rejects a newly introduced fixture home path without exclusion",
  (f) => {
    writeFileSync(join(f.payload, "new-doc.md"), "public fixture /Users/fixtureperson/example");
    assert.throws(() => finalizePublicDocs(f.args), /PAYLOAD_SCAN_FINDINGS/);
    assert.deepEqual(f.events, ["collect", "scan"]);
  },
);
