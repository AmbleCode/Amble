import { expect, it } from "vitest";
import {
  GitToolsStashDetailsSchema,
  GitToolsStashRecoveryCandidatesSchema,
} from "@getpaseo/protocol/git-tools";
import {
  selectedStashComponent,
  stashRecoveryEligibility,
  replaceStashRecoveryPage,
  stashRecoveryNotice,
  stashRecoveryRequiresInspection,
} from "./stash-read-model";
const oid = "c".repeat(40);
const details = GitToolsStashDetailsSchema.parse({
  workspaceId: "workspace",
  oid,
  membership: { kind: "absent" },
  subject: null,
  createdAt: null,
  classification: "stash-shaped-candidate",
  parents: {
    baseOid: "a".repeat(40),
    indexOid: "b".repeat(40),
    workingOid: oid,
    untrackedOid: null,
  },
  components: [
    {
      side: "index",
      presence: "present",
      basis: { fromOid: "a".repeat(40), toOid: "b".repeat(40), comparison: "parent" },
      files: [],
    },
    {
      side: "working",
      presence: "present",
      basis: { fromOid: "b".repeat(40), toOid: oid, comparison: "parent" },
      files: [],
    },
    {
      side: "untracked",
      presence: "absent",
      basis: { fromOid: null, toOid: null, comparison: "root" },
      files: [],
    },
  ],
});
const page = GitToolsStashRecoveryCandidatesSchema.parse({
  workspaceId: "workspace",
  entries: [
    {
      candidateId: "candidate",
      oid,
      subject: null,
      createdAt: null,
      classification: "stash-shaped-candidate",
    },
  ],
  scanToken: "host-token",
  expiresAtMs: 1000,
  coverage: "partial",
  stoppedBy: "candidate-limit",
  scannedCount: 1,
  nextCursor: "opaque-cursor",
});
it("keeps an absent untracked component distinct from an unchanged present component", () => {
  expect(
    selectedStashComponent(details, { oid, side: "untracked", path: null, reviewOpen: true })
      ?.presence,
  ).toBe("absent");
  expect(
    selectedStashComponent(details, { oid, side: "working", path: null, reviewOpen: true })
      ?.presence,
  ).toBe("present");
  expect(
    selectedStashComponent(details, {
      oid: "d".repeat(40),
      side: "working",
      path: null,
      reviewOpen: true,
    }),
  ).toBeNull();
});
it("requires a current candidate and unexpired scan without manufacturing membership", () => {
  expect(stashRecoveryEligibility(page, "candidate", 999)).toBeNull();
  expect(stashRecoveryEligibility(page, "candidate", 1000)).toContain("expired");
  expect(stashRecoveryEligibility(page, "missing", 999)).toContain("not in");
});
it("retains each candidate page's own host scan token instead of merging older candidates under new authority", () => {
  const incoming = GitToolsStashRecoveryCandidatesSchema.parse({
    ...page,
    scanToken: "new-host-token",
    entries: [],
    coverage: "complete",
    stoppedBy: "end",
    nextCursor: undefined,
  });
  const selected = replaceStashRecoveryPage(page, incoming);
  expect(selected).toBe(incoming);
  expect(selected.entries).toEqual([]);
  expect(selected.scanToken).toBe("new-host-token");
});
it("distinguishes a new reference from already-listed recovery and claims no apply/index effect", () => {
  const membership = { kind: "listed" as const, index: 3 };
  expect(stashRecoveryNotice({ oid, membership, effect: "stored" })).toContain(
    "reference was recovered",
  );
  expect(stashRecoveryNotice({ oid, membership, effect: "already-listed" })).toContain(
    "already listed",
  );
  expect(stashRecoveryNotice({ oid, membership, effect: "stored" })).toContain("not changed");
});

it("requires inspection after unknown recovery without blocking unrelated operation owners", () => {
  expect(
    stashRecoveryRequiresInspection(
      "stashRecover",
      "GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED: inspect",
    ),
  ).toBe(true);
  expect(
    stashRecoveryRequiresInspection("stashRecover", "GIT_TOOLS_OPERATION_FAILED: result unknown"),
  ).toBe(true);
  expect(stashRecoveryRequiresInspection("stashRecover", "GIT_TOOLS_STALE_STATE: refresh")).toBe(
    false,
  );
  expect(
    stashRecoveryRequiresInspection("commit", "GIT_TOOLS_OPERATION_FAILED: result unknown"),
  ).toBe(false);
});
