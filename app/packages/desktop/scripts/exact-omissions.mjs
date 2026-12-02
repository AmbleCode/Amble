// Review-only preparation control: caller must use a fresh, task-owned generated tree.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstatSync, existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
const hash = (b) => createHash("sha256").update(b).digest("hex");
const OMIT = [
  "gems/gems/dotenv-2.8.1/README.md",
  "gems/gems/fastlane-2.242.0/fastlane/swift/formatting/Brewfile.lock.json",
  "gems/gems/mini_magick-4.13.2/README.md",
  "gems/gems/security-0.4.0/README.md",
  "gems/gems/xcpretty-0.4.1/spec/fixtures/raw_kiwi_compilation_fail.txt",
  "gems/gems/xcpretty-0.4.1/spec/fixtures/raw_kiwi_fail.txt",
  "gems/gems/xcpretty-0.4.1/spec/fixtures/raw_specta_fail.txt",
  "ruby/lib/ruby/gems/3.3.0/gems/debug-1.9.2/CONTRIBUTING.md",
].sort();
function ordinary(root, relative) {
  assert(
    relative &&
      !path.isAbsolute(relative) &&
      relative.split("/").every((p) => p && p !== "." && p !== ".."),
    "BAD_PATH",
  );
  assert(lstatSync(root).isDirectory() && !lstatSync(root).isSymbolicLink(), "BAD_ROOT");
  let file = root;
  for (const part of relative.split("/")) {
    file = path.join(file, part);
    assert(!lstatSync(file).isSymbolicLink(), "LINKED_PATH");
  }
  assert(lstatSync(file).isFile(), "NONREGULAR_FILE");
  return file;
}
export function applyExactOmissions({
  payloadRoot,
  proposalBytes,
  proposalSha256,
  noticeBytes,
  protectedFiles,
}) {
  assert.equal(hash(proposalBytes), proposalSha256, "PROPOSAL_HASH");
  const p = JSON.parse(proposalBytes);
  assert.equal(p.schema, "amble-exact-generated-omission-proposal/v1");
  const omit = p.rows.filter((r) => r.disposition === "PROPOSE_EXACT_OMIT_AFTER_REVIEW");
  assert.deepEqual(omit.map((r) => r.path).sort(), OMIT, "EXACT_PATH_SET");
  assert.equal(p.rows.filter((r) => r.disposition === "KEEP").length, 3, "KEEP_COUNT");
  const resolved = p.rows.map((r) => {
    const file = ordinary(payloadRoot, r.path);
    assert.equal(hash(readFileSync(file)), r.expectedSha256, "DOC_HASH");
    return { file, row: r };
  });
  for (const r of protectedFiles)
    assert.equal(hash(readFileSync(ordinary(payloadRoot, r.path))), r.sha256, "NOTICE_HASH");
  assert.equal(
    p.noticeAddition.path,
    "gems/gems/mini_magick-4.13.2/NOTICE-example-attributions.txt",
  );
  assert.equal(hash(noticeBytes), p.noticeAddition.sha256, "ADDED_NOTICE_HASH");
  assert.equal(noticeBytes.length, p.noticeAddition.bytes);
  const added = path.join(payloadRoot, p.noticeAddition.path);
  assert(!existsSync(added), "NOTICE_ALREADY_EXISTS");
  // No mutation before all exact-file/notice preconditions succeed.
  writeFileSync(added, noticeBytes, { flag: "wx" });
  for (const { file, row } of resolved)
    if (row.disposition === "PROPOSE_EXACT_OMIT_AFTER_REVIEW") unlinkSync(file);
  for (const r of protectedFiles)
    assert.equal(hash(readFileSync(ordinary(payloadRoot, r.path))), r.sha256, "NOTICE_HASH");
  return { omitted: 8, kept: 3, addedNotice: p.noticeAddition.path };
}
