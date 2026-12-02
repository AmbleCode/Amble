// New generated payload only; original policies, archives and frozen payload stay intact.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { applyExactOmissions } from "./exact-omissions.mjs";
const pins = {
  omission: "c450f38bda1d815f9d529c8592c065fc478072687429eb8f9a5e463488a2f3cc",
  prefix: "df14b384b210a81f4f17a9e3636ce2fa9e9f2d2e99d8d08cd22eabb0363fb138",
};
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
function ordinary(root, relative) {
  assert(
    path.isAbsolute(root) && lstatSync(root).isDirectory() && !lstatSync(root).isSymbolicLink(),
    "BAD_ROOT",
  );
  assert(
    relative &&
      !path.isAbsolute(relative) &&
      relative.split("/").every((p) => p && p !== "." && p !== ".."),
    "BAD_PATH",
  );
  let file = root;
  for (const part of relative.split("/")) {
    file = path.join(file, part);
    assert(!lstatSync(file).isSymbolicLink(), "LINKED_PATH");
  }
  assert(lstatSync(file).isFile(), "NONREGULAR_FILE");
  return file;
}
function checked(root, row) {
  const file = ordinary(root, row.path),
    bytes = readFileSync(file);
  assert.equal(bytes.length, row.bytes, "FILE_SIZE");
  assert.equal(hash(bytes), row.sha256, "FILE_HASH");
  return bytes;
}
export function loadPublicDocPolicy(directory) {
  const omissionBytes = readFileSync(ordinary(directory, "exact-omissions.json"));
  const prefixBytes = readFileSync(ordinary(directory, "public-example-prefix-proposal.json"));
  assert.equal(hash(omissionBytes), pins.omission, "OMISSION_POLICY_HASH");
  assert.equal(hash(prefixBytes), pins.prefix, "PREFIX_POLICY_HASH");
  const omission = JSON.parse(omissionBytes),
    prefix = JSON.parse(prefixBytes);
  const noticeBytes = checked(directory, {
    ...omission.noticeAddition,
    path: "NOTICE-example-attributions.txt",
  });
  assert.equal(prefix.protectedLicenseEvidence.length, 7, "SEVEN_LICENSES_REQUIRED");
  assert.equal(
    new Set(prefix.protectedLicenseEvidence.map((r) => r.path)).size,
    7,
    "LICENSE_PATH_DUPLICATE",
  );
  return { omissionBytes, prefixBytes, noticeBytes };
}
export function transformPublicExample(before, row) {
  assert.equal(before.length, row.beforeBytes, "BEFORE_SIZE");
  assert.equal(hash(before), row.beforeSha256, "BEFORE_HASH");
  let text = before.toString("utf8");
  assert(Buffer.from(text).equals(before), "UTF8_ROUNDTRIP");
  const lines = new Set();
  const original = text.split("\n");
  for (const rule of row.literalRules) {
    assert(
      rule.before &&
        rule.after &&
        Number.isSafeInteger(rule.expectedOccurrences) &&
        rule.expectedOccurrences > 0,
      "BAD_LITERAL_RULE",
    );
    assert.equal(text.split(rule.before).length - 1, rule.expectedOccurrences, "LITERAL_COUNT");
    original.forEach((line, index) => {
      if (line.includes(rule.before)) lines.add(index + 1);
    });
    text = text.split(rule.before).join(rule.after);
  }
  assert.deepEqual(
    [...lines].sort((a, b) => a - b),
    row.affectedOriginalLines,
    "LINE_IDENTITY",
  );
  const after = Buffer.from(text);
  assert.equal(after.length, row.afterBytes, "AFTER_SIZE");
  assert.equal(hash(after), row.afterSha256, "AFTER_HASH");
  assert.equal(text.split("\n").length, original.length, "LINE_COUNT");
  if (row.acknowledgement) {
    const offset = before.indexOf(Buffer.from("# Acknowledgement"));
    assert(offset >= 0, "ACK_MISSING");
    const ack = before.subarray(offset),
      changed = after.subarray(after.indexOf(Buffer.from("# Acknowledgement")));
    assert.equal(ack.length, row.acknowledgement.bytes, "ACK_SIZE");
    assert.equal(hash(ack), row.acknowledgement.sha256, "ACK_HASH");
    assert(ack.equals(changed) && row.acknowledgement.unchanged === true, "ACK_CHANGED");
  }
  return after;
}
export function finalizePublicDocs({ payloadRoot, policy, collect, scan }) {
  // Recheck exact policy bytes at the execution boundary, including all seven licenses.
  assert.equal(hash(policy.omissionBytes), pins.omission, "OMISSION_POLICY_HASH");
  assert.equal(hash(policy.prefixBytes), pins.prefix, "PREFIX_POLICY_HASH");
  const omission = JSON.parse(policy.omissionBytes),
    prefix = JSON.parse(policy.prefixBytes);
  const protectedFiles = prefix.protectedLicenseEvidence;
  assert.equal(protectedFiles.length, 7, "SEVEN_LICENSES_REQUIRED");
  const keep = omission.rows.filter((r) => r.disposition === "KEEP");
  assert.deepEqual(
    prefix.rows.map((r) => r.path).sort(),
    keep.map((r) => r.path).sort(),
    "EXACT_KEEP_SET",
  );
  const changes = prefix.rows.map((row) => {
    assert.equal(
      row.beforeSha256,
      keep.find((r) => r.path === row.path).expectedSha256,
      "KEEP_ORIGINAL_BINDING",
    );
    const file = ordinary(payloadRoot, row.path);
    return { file, after: transformPublicExample(readFileSync(file), row) };
  });
  for (const row of protectedFiles) checked(payloadRoot, row);
  // The omission helper must see every ORIGINAL document before any prefix replacement.
  applyExactOmissions({
    payloadRoot,
    proposalBytes: policy.omissionBytes,
    proposalSha256: pins.omission,
    noticeBytes: policy.noticeBytes,
    protectedFiles,
  });
  for (const change of changes) writeFileSync(change.file, change.after);
  const preserved = [...protectedFiles, omission.noticeAddition];
  for (const row of preserved) checked(payloadRoot, row);
  collect(); // Production caller binds the existing full recursive collector.
  for (const row of preserved) checked(path.join(payloadRoot, "LICENSES"), row);
  const findings = scan(); // Production caller binds unchanged complete payload audit.
  assert(Array.isArray(findings), "SCAN_RESULT");
  assert.equal(findings.length, 0, "PAYLOAD_SCAN_FINDINGS");
  return { omitted: 8, transformed: 3, preservedLicenses: 7, addedNotice: 1 };
}
