import { expect, test } from "vitest";
import { evidence, memoryFixture } from "../../agent-tools/agent-memory/memory.fixture.js";
import type { MemoryWrite } from "./index.js";

const write = (change: MemoryWrite["change"], requestId = "request1") => ({
  action: "propose" as const,
  write: { requestId, change, evidence: [evidence] },
});
test("agent add/patch/remove stage in the existing proposal queue; only owner digest review mutates Memory", async () => {
  const h = memoryFixture();
  const [added] = await h.service.executeMemoryChange(
    h.access,
    write({ action: "add", title: "Build", text: "Build once." }),
  );
  expect(h.f.applyCount).toBe(0);
  expect(h.f.state!.memoryProposals![0].scan.severity).toBe("none");
  await expect(
    h.service.executeMemoryChange(h.access, {
      action: "decide",
      id: added.id,
      expectedDigest: added.digest,
      decision: "approve",
    }),
  ).rejects.toThrow("DENIED");
  await expect(
    h.service.executeMemoryChange(h.owner, {
      action: "decide",
      id: added.id,
      expectedDigest: "a".repeat(64),
      decision: "approve",
    }),
  ).rejects.toThrow("REVIEW_CHANGED");
  await h.service.executeMemoryChange(h.owner, {
    action: "decide",
    id: added.id,
    expectedDigest: added.digest,
    decision: "approve",
  });
  expect(h.f.memory.entries).toHaveLength(2);
  const [patched] = await h.service.executeMemoryChange(
    h.access,
    write({ action: "patch", match: "affected", replacement: "focused" }, "request2"),
  );
  expect(patched.change.entry.text).toBe("Run focused tests.");
  expect(h.f.memory.entries[0].text).toBe("Run affected tests.");
  await h.service.executeMemoryChange(h.owner, {
    action: "decide",
    id: patched.id,
    expectedDigest: patched.digest,
    decision: "approve",
  });
  const [removed] = await h.service.executeMemoryChange(
    h.access,
    write({ action: "remove", match: "focused" }, "request3"),
  );
  await h.service.executeMemoryChange(h.owner, {
    action: "decide",
    id: removed.id,
    expectedDigest: removed.digest,
    decision: "approve",
  });
  expect(h.f.memory.entries.map((row) => row.title)).toEqual(["Build"]);
});
test("unique substring means one occurrence, including overlapping matches and multiple entries", async () => {
  const h = memoryFixture();
  h.f.memory.entries[0].text = "aaaa";
  await expect(
    h.service.executeMemoryChange(
      h.access,
      write({ action: "patch", match: "aa", replacement: "b" }),
    ),
  ).rejects.toThrow("MATCH_NOT_UNIQUE");
  h.f.memory.entries[0].text = "needle";
  h.f.memory.entries.push({ ...h.f.memory.entries[0], id: "second" });
  await expect(
    h.service.executeMemoryChange(h.access, write({ action: "remove", match: "needle" })),
  ).rejects.toThrow("MATCH_NOT_UNIQUE");
  await expect(
    h.service.executeMemoryChange(
      h.access,
      write({ action: "patch", match: "missing", replacement: "b" }),
    ),
  ).rejects.toThrow("MATCH_NOT_UNIQUE");
  h.f.memory.entries = [{ ...h.f.memory.entries[0], enabled: false }];
  await expect(
    h.service.executeMemoryChange(
      h.access,
      write({ action: "patch", match: "needle", replacement: "b" }),
    ),
  ).rejects.toThrow("MATCH_NOT_UNIQUE");
});
test("stale snapshot and target revision fail CAS, declined changes never apply", async () => {
  const h = memoryFixture();
  const [proposal] = await h.service.executeMemoryChange(
    h.access,
    write({ action: "remove", match: "affected" }),
  );
  h.f.memory.revision = "newer";
  await expect(
    h.service.executeMemoryChange(h.owner, {
      action: "decide",
      id: proposal.id,
      expectedDigest: proposal.digest,
      decision: "approve",
    }),
  ).rejects.toThrow("CONFLICT");
  expect(h.f.applyCount).toBe(0);
  await h.service.executeMemoryChange(h.owner, {
    action: "decide",
    id: proposal.id,
    expectedDigest: proposal.digest,
    decision: "decline",
  });
  expect(h.f.applyCount).toBe(0);
});
test("current grants, Memory Off, profile consent and source project/revision are required", async () => {
  const h = memoryFixture();
  h.f.allowed = false;
  await expect(
    h.service.executeMemoryChange(h.access, write({ action: "remove", match: "affected" })),
  ).rejects.toThrow("DENIED");
  h.f.allowed = true;
  h.f.memoryEnabled = false;
  await expect(
    h.service.executeMemoryChange(h.access, write({ action: "remove", match: "affected" })),
  ).rejects.toThrow("MEMORY_OFF");
  h.f.memoryEnabled = true;
  h.f.consent.enabled = false;
  await expect(
    h.service.executeMemoryChange(h.access, write({ action: "remove", match: "affected" })),
  ).rejects.toThrow("CONSENT_REQUIRED");
  h.f.consent.enabled = true;
  await expect(
    h.service.executeMemoryChange(h.access, {
      action: "propose",
      write: {
        ...write({ action: "remove", match: "affected" }).write,
        evidence: [{ ...evidence, projectId: "other" }],
      },
    }),
  ).rejects.toThrow("EVIDENCE_CHANGED");
  h.f.validEvidence = false;
  await expect(
    h.service.executeMemoryChange(h.access, write({ action: "remove", match: "affected" })),
  ).rejects.toThrow("EVIDENCE_CHANGED");
});
test("revocation at the existing Memory write fence prevents writes", async () => {
  const h = memoryFixture();
  const [proposal] = await h.service.executeMemoryChange(
    h.access,
    write({ action: "remove", match: "affected" }),
  );
  h.f.beforeApply = () => {
    h.f.allowed = false;
  };
  await expect(
    h.service.executeMemoryChange(h.owner, {
      action: "decide",
      id: proposal.id,
      expectedDigest: proposal.digest,
      decision: "approve",
    }),
  ).rejects.toThrow("DENIED");
  expect(h.f.applyCount).toBe(0);
});
test("scanner is advisory, review is digest-bound and new findings require fresh review", async () => {
  const h = memoryFixture();
  h.f.scan = {
    severity: "block-recommended",
    findings: [{ kind: "secret", message: "Potential secret", index: 0, length: 4 }],
  };
  const [proposal] = await h.service.executeMemoryChange(
    h.access,
    write({ action: "add", title: "Review", text: "Sensitive reference" }),
  );
  expect(proposal.scan.severity).toBe("block-recommended");
  h.f.scan.severity = "review";
  await expect(
    h.service.executeMemoryChange(h.owner, {
      action: "decide",
      id: proposal.id,
      expectedDigest: proposal.digest,
      decision: "approve",
    }),
  ).rejects.toThrow("REVIEW_CHANGED");
  h.f.scan.severity = "block-recommended";
  await h.service.executeMemoryChange(h.owner, {
    action: "decide",
    id: proposal.id,
    expectedDigest: proposal.digest,
    decision: "approve",
  });
  expect(h.f.applyCount).toBe(1);
});
test("bounded writes ask for consolidation; retries preserve identity and application recovery", async () => {
  const h = memoryFixture();
  const request = write({ action: "patch", match: "affected", replacement: "focused" });
  const [proposal] = await h.service.executeMemoryChange(h.access, request);
  expect(await h.service.executeMemoryChange(h.access, request)).toEqual([proposal]);
  await expect(
    h.service.executeMemoryChange(
      h.access,
      write({ action: "patch", match: "affected", replacement: "different" }),
    ),
  ).rejects.toThrow("CONFLICT");
  h.f.failProposalSave = true;
  const review = {
    action: "decide" as const,
    id: proposal.id,
    expectedDigest: proposal.digest,
    decision: "approve" as const,
  };
  await expect(h.service.executeMemoryChange(h.owner, review)).rejects.toThrow(
    "sidecar save failed",
  );
  await h.service.executeMemoryChange(h.owner, review);
  expect(h.f.applyCount).toBe(1);
  h.f.memory.entries = Array.from({ length: 40 }, (_, i) => ({
    ...h.f.memory.entries[0],
    id: `e${i}`,
  }));
  await expect(
    h.service.executeMemoryChange(
      h.access,
      write({ action: "add", title: "More", text: "More" }, "limit"),
    ),
  ).rejects.toThrow("Consolidate");
});
test("tampered proposals and cross-scope stored rows fail closed; legacy agent proposal denial remains", async () => {
  const h = memoryFixture();
  await h.service.executeMemoryChange(h.access, write({ action: "remove", match: "affected" }));
  h.f.state!.memoryProposals![0].change.entry.text = "tampered";
  await expect(h.service.executeMemoryChange(h.owner, { action: "list" })).rejects.toThrow(
    "UNAVAILABLE",
  );
  await expect(
    h.service.execute(
      { projectId: "project", actor: "agent", authorize: async () => true },
      { action: "propose", title: "x", text: "x", applicability: "x", evidence: [] },
    ),
  ).rejects.toThrow();
});

test("a stale source does not lock the owner review: list still works and the row can be declined, not approved", async () => {
  const h = memoryFixture();
  const [stale] = await h.service.executeMemoryChange(
    h.access,
    write({ action: "add", title: "Old", text: "Old note." }, "stale-request"),
  );
  const [other] = await h.service.executeMemoryChange(
    h.access,
    write({ action: "add", title: "New", text: "New note." }, "other-request"),
  );
  h.f.validEvidence = false;
  // The agent's own list keeps failing closed; the owner's review list does not.
  await expect(h.service.executeMemoryChange(h.access, { action: "list" })).rejects.toThrow(
    "EVIDENCE_CHANGED",
  );
  const listed = await h.service.executeMemoryChange(h.owner, { action: "list" });
  expect(listed.map((row) => row.id).sort()).toEqual([stale.id, other.id].sort());
  await expect(
    h.service.executeMemoryChange(h.owner, {
      action: "decide",
      id: stale.id,
      expectedDigest: stale.digest,
      decision: "approve",
    }),
  ).rejects.toThrow("EVIDENCE_CHANGED");
  expect(h.f.applyCount).toBe(0);
  await h.service.executeMemoryChange(h.owner, {
    action: "decide",
    id: stale.id,
    expectedDigest: stale.digest,
    decision: "decline",
  });
  expect(h.f.applyCount).toBe(0);
  const after = await h.service.executeMemoryChange(h.owner, { action: "list" });
  expect(after.find((row) => row.id === stale.id)?.decision).toBe("declined");
  // A decline never lets the agent decide: the owner-only gate is unchanged.
  await expect(
    h.service.executeMemoryChange(h.access, {
      action: "decide",
      id: other.id,
      expectedDigest: other.digest,
      decision: "decline",
    }),
  ).rejects.toThrow("DENIED");
});

test("a full proposal queue drops the oldest decided rows so a bot can propose again, never pending rows", async () => {
  const h = memoryFixture();
  for (let index = 0; index < 128; index += 1) {
    const [row] = await h.service.executeMemoryChange(
      h.access,
      write({ action: "add", title: `T${index}`, text: `Text ${index}.` }, `request-${index}`),
    );
    await h.service.executeMemoryChange(h.owner, {
      action: "decide",
      id: row.id,
      expectedDigest: row.digest,
      decision: "decline",
    });
  }
  expect(h.f.state!.memoryProposals).toHaveLength(128);
  const [fresh] = await h.service.executeMemoryChange(
    h.access,
    write({ action: "add", title: "Fresh", text: "Fresh text." }, "fresh-request"),
  );
  expect(fresh.decision).toBe("pending");
  expect(h.f.state!.memoryProposals).toHaveLength(128);
  expect(h.f.state!.memoryProposals!.filter((row) => row.decision === "pending")).toHaveLength(1);
});
