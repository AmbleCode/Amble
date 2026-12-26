import { expect, test } from "vitest";
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { FileUserMemoryStorage, UserProfileMemory, type UserProfileState } from "./index.js";
import {
  ProjectLessonsService,
  type MemoryAccess,
  type MemoryProposalState,
} from "../../knowledge-and-memory/project-lessons/index.js";
import { evidence, memoryFixture } from "./memory.fixture.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

function profileFixture() {
  const h = memoryFixture();
  const profiles = new Map<string, UserProfileState>();
  const proposals = new Map<string, MemoryProposalState>();
  const profile = new UserProfileMemory({
    load: async (id) => structuredClone(profiles.get(id) ?? null),
    save: async (id, next, expected) => {
      if ((profiles.get(id)?.revision ?? 0) !== expected) throw Error("PROFILE_CAS");
      profiles.set(id, structuredClone(next));
    },
  });
  const access: MemoryAccess = { ...h.access, scope: { kind: "user", ownerId: "account" } };
  const owner: MemoryAccess = { ...access, actor: "owner" };
  h.ports.memoryChanges = {
    ...h.ports.memoryChanges!,
    readConsent: (currentAccess) => profile.readConsent(currentAccess),
    readMemory: (currentAccess) => profile.readMemory(currentAccess),
    apply: (currentAccess, proposal, guard) => profile.apply(currentAccess, proposal, guard),
    userProposals: {
      load: async (id) => structuredClone(proposals.get(id) ?? null),
      save: async (id, next, expected) => {
        if ((proposals.get(id)?.revision ?? 0) !== expected) throw Error("PROPOSAL_CAS");
        proposals.set(id, structuredClone(next));
      },
    },
  };
  return {
    ...h,
    access,
    owner,
    profile,
    profiles,
    proposals,
    service: new ProjectLessonsService(h.ports),
  };
}
test("user profile defaults off, requires owner consent and is separate from project Memory", async () => {
  const h = profileFixture();
  expect(await h.profile.readConsent(h.access)).toEqual({
    enabled: false,
    sessionSnapshot: false,
    revision: "0",
  });
  await expect(h.profile.readMemory(h.access)).rejects.toThrow("CONSENT_REQUIRED");
  await expect(
    h.profile.setConsent(h.access, { enabled: true, sessionSnapshot: true }, "0"),
  ).rejects.toThrow("DENIED");
  await h.profile.setConsent(h.owner, { enabled: true, sessionSnapshot: false }, "0");
  await expect(
    h.profile.setConsent(h.owner, { enabled: true, sessionSnapshot: true }, "0"),
  ).rejects.toThrow("CONFLICT");
  await expect(
    h.profile.readConsent({ ...h.access, scope: { kind: "project", projectId: "project" } }),
  ).rejects.toThrow("DENIED");
  await expect(
    h.profile.readConsent({ ...h.access, scope: { kind: "user", ownerId: "other" } }),
  ).rejects.toThrow("DENIED");
  expect(h.f.memory.entries[0].text).toBe("Run affected tests.");
});
test("profile add/edit/remove uses existing proposal owner, preserves provenance and dedupes application IDs", async () => {
  const h = profileFixture();
  await h.profile.setConsent(h.owner, { enabled: true, sessionSnapshot: true }, "0");
  const stage = async (
    change: Parameters<typeof h.service.executeMemoryChange>[1] & { action: "propose" },
  ) => (await h.service.executeMemoryChange(h.access, change))[0];
  const addition = await stage({
    action: "propose",
    write: {
      requestId: "r1",
      evidence: [evidence],
      change: { action: "add", title: "Preference", text: "Use readable diffs." },
    },
  });
  expect((await h.profile.readMemory(h.access)).entries).toEqual([]);
  const approve = {
    action: "decide" as const,
    id: addition.id,
    expectedDigest: addition.digest,
    decision: "approve" as const,
  };
  await h.service.executeMemoryChange(h.owner, approve);
  await h.profile.apply(h.owner, addition, async () => undefined);
  expect((await h.profile.readMemory(h.access)).entries).toHaveLength(1);
  const edit = await stage({
    action: "propose",
    write: {
      requestId: "r2",
      evidence: [evidence],
      change: { action: "patch", match: "readable", replacement: "focused" },
    },
  });
  await h.service.executeMemoryChange(h.owner, {
    action: "decide",
    id: edit.id,
    expectedDigest: edit.digest,
    decision: "approve",
  });
  expect((await h.profile.readMemory(h.access)).entries[0]).toMatchObject({
    text: "Use focused diffs.",
    evidence: [evidence],
  });
  const removal = await stage({
    action: "propose",
    write: {
      requestId: "r3",
      evidence: [evidence],
      change: { action: "remove", match: "focused" },
    },
  });
  await h.service.executeMemoryChange(h.owner, {
    action: "decide",
    id: removal.id,
    expectedDigest: removal.digest,
    decision: "approve",
  });
  expect((await h.profile.readMemory(h.access)).entries).toEqual([]);
  expect(h.f.state).toBeNull();
  expect(h.proposals.get("account")!.memoryProposals).toHaveLength(3);
});
test("reconsent invalidates pending proposals and revoked source grants block profile approval", async () => {
  const h = profileFixture();
  await h.profile.setConsent(h.owner, { enabled: true, sessionSnapshot: true }, "0");
  const [proposal] = await h.service.executeMemoryChange(h.access, {
    action: "propose",
    write: {
      requestId: "r",
      evidence: [evidence],
      change: { action: "add", title: "x", text: "x" },
    },
  });
  h.f.validEvidence = false;
  await expect(
    h.service.executeMemoryChange(h.owner, {
      action: "decide",
      id: proposal.id,
      expectedDigest: proposal.digest,
      decision: "approve",
    }),
  ).rejects.toThrow("EVIDENCE_CHANGED");
  h.f.validEvidence = true;
  await h.profile.setConsent(h.owner, { enabled: false, sessionSnapshot: false }, "1");
  await h.profile.setConsent(h.owner, { enabled: true, sessionSnapshot: true }, "2");
  await expect(
    h.service.executeMemoryChange(h.owner, {
      action: "decide",
      id: proposal.id,
      expectedDigest: proposal.digest,
      decision: "approve",
    }),
  ).rejects.toThrow("REVIEW_CHANGED");
});
test("owner can revoke profile consent while Memory is Off, without enabling recall or writes", async () => {
  const h = profileFixture();
  await h.profile.setConsent(h.owner, { enabled: true, sessionSnapshot: true }, "0");
  h.f.memoryEnabled = false;
  expect((await h.profile.readConsent(h.owner)).enabled).toBe(true);
  await h.profile.setConsent(h.owner, { enabled: false, sessionSnapshot: false }, "1");
  await expect(h.profile.readMemory(h.owner)).rejects.toThrow("MEMORY_OFF");
  await expect(
    h.profile.setConsent(h.owner, { enabled: true, sessionSnapshot: true }, "2"),
  ).rejects.toThrow("MEMORY_OFF");
});
test("private profile storage survives restart, enforces CAS and retains malformed bytes instead of resetting", async () => {
  const root = await createTempDir("amble-user-memory-", { cleanup: "manual" });
  try {
    const h = profileFixture();
    const storage = new FileUserMemoryStorage(root);
    const profile = new UserProfileMemory(storage.profile);
    await profile.setConsent(h.owner, { enabled: true, sessionSnapshot: true }, "0");
    expect(
      (await new UserProfileMemory(new FileUserMemoryStorage(root).profile).readConsent(h.owner))
        .revision,
    ).toBe("1");
    const raw = (await storage.profile.load("account")) as UserProfileState;
    await expect(
      storage.profile.save("account", { ...raw, revision: 1 }, 0, async () => undefined),
    ).rejects.toThrow("CONFLICT");
    await expect(
      storage.profile.save("account", { ...raw, revision: 2 }, 1, async () => {
        throw Error("revoked");
      }),
    ).rejects.toThrow("revoked");
    expect(((await storage.profile.load("account")) as UserProfileState).revision).toBe(1);
    const [name] = await readdir(root);
    const file = path.join(root, name);
    await writeFile(file, "malformed bytes");
    await expect(profile.readConsent(h.owner)).rejects.toThrow("UNAVAILABLE");
    expect(await readFile(file, "utf8")).toBe("malformed bytes");
  } finally {
    await removeTempDir(root);
  }
});
test("concurrent reviewed profile proposals cannot overwrite a newer accepted revision", async () => {
  const h = profileFixture();
  await h.profile.setConsent(h.owner, { enabled: true, sessionSnapshot: true }, "0");
  const stage = async (requestId: string) =>
    (
      await h.service.executeMemoryChange(h.access, {
        action: "propose",
        write: {
          requestId,
          evidence: [evidence],
          change: { action: "add", title: requestId, text: "Preference" },
        },
      })
    )[0];
  const a = await stage("first");
  const b = await stage("second");
  await h.service.executeMemoryChange(h.owner, {
    action: "decide",
    id: a.id,
    expectedDigest: a.digest,
    decision: "approve",
  });
  await expect(
    h.service.executeMemoryChange(h.owner, {
      action: "decide",
      id: b.id,
      expectedDigest: b.digest,
      decision: "approve",
    }),
  ).rejects.toThrow("CONFLICT");
  expect((await h.profile.readMemory(h.access)).entries.map((row) => row.title)).toEqual(["first"]);
});
test("owner-entered facts: the agent actor can never write or read the management view, and an edit keeps provenance", async () => {
  const h = profileFixture();
  const input = {
    id: "fact",
    title: "T",
    text: "Likes metric.",
    enabled: true,
    expectedRevision: null,
  };
  await expect(h.profile.ownerSave(h.access, input)).rejects.toThrow("DENIED");
  await expect(h.profile.readForOwner(h.access)).rejects.toThrow("DENIED");
  await expect(h.profile.ownerRemove(h.access, "fact", "r")).rejects.toThrow("DENIED");
  expect(h.profiles.size).toBe(0);
  // Saving is the owner's explicit sharing decision: it switches the profile on once.
  expect((await h.profile.readForOwner(h.owner)).consent.enabled).toBe(false);
  const saved = await h.profile.ownerSave(h.owner, input);
  const view = await h.profile.readForOwner(h.owner);
  expect(view.consent).toMatchObject({ enabled: true, sessionSnapshot: true });
  expect(view.entries).toHaveLength(1);
  const edited = await h.profile.ownerSave(h.owner, {
    ...input,
    text: "Likes metric and ISO dates.",
    expectedRevision: saved.revision,
  });
  expect(edited.revision).not.toBe(saved.revision);
  expect(edited.evidence).toEqual(saved.evidence);
  await expect(
    h.profile.ownerSave(h.owner, { ...input, expectedRevision: saved.revision }),
  ).rejects.toThrow("CONFLICT");
  await h.profile.ownerRemove(h.owner, "fact", edited.revision);
  expect((await h.profile.readForOwner(h.owner)).entries).toEqual([]);
  // The existing recall path still reads only what consent allows.
  expect((await h.profile.readMemory(h.owner)).entries).toEqual([]);
});
