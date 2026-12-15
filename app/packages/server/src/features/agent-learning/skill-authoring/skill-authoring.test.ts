import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  MAX_STACKED_SKILLS,
  MemorySkillAuthoringPersistence,
  SkillAuthoringService,
  SkillAuthoringStore,
  createProjectSkillTrust,
  createSkillFolder,
  createTrustedSkillView,
  diffSkillContent,
  expandSkillInvocations,
  registerSkillAuthoringToolsInScope,
  reviewInstallCandidate,
  skillProposalNudge,
  validateSkillConformance,
  withSkillCommands,
  type ContentScanner,
  type SkillOwner,
  type SkillWriterPort,
} from "./index.js";
import { sha256 } from "./contracts.js";
import { admitted } from "../../../server/orchestration-skills/setup-import-validation.js";

const skill = (name: string, body = "Do the thing carefully.") =>
  `---\nname: ${name}\ndescription: Helps with ${name}\n---\n${body}\n`;

function memoryWriter() {
  const files = new Map<string, string>();
  const key = (t: { scope: string; projectId?: string; name: string }) =>
    `${t.scope}:${t.projectId ?? ""}:${t.name}`;
  const writer: SkillWriterPort = {
    async list() {
      return [...files.entries()].map(([k, content]) => ({
        name: k.split(":")[2]!,
        description: "d",
        revision: sha256(content),
      }));
    },
    async read(t) {
      const content = files.get(key(t));
      return content === undefined
        ? null
        : { name: t.name, description: "d", revision: sha256(content), content, files: [] };
    },
    async create(t, content) {
      if (files.has(key(t))) return "exists";
      files.set(key(t), content);
      return "created";
    },
    async replace(t, content, expected) {
      const current = files.get(key(t));
      if (current === undefined) return "missing";
      if (sha256(current) !== expected) return "conflict";
      files.set(key(t), content);
      return "saved";
    },
    async archive(t, expected) {
      const current = files.get(key(t));
      if (current === undefined) return "missing";
      if (sha256(current) !== expected) return "conflict";
      files.delete(key(t));
      return "removed";
    },
  };
  return { files, key, writer };
}

const owner = (ownerId = "owner-1", allowed = true): SkillOwner => ({
  kind: "owner",
  ownerId,
  authorize: async () => allowed,
});
const cleanScanner: ContentScanner = () => ({ findings: [], severity: "none" });

function setup(options: { scanner?: ContentScanner | null; authorize?: boolean } = {}) {
  const memory = memoryWriter();
  const store = new SkillAuthoringStore(new MemorySkillAuthoringPersistence());
  let n = 0;
  const service = new SkillAuthoringService({
    store,
    writer: memory.writer,
    scanner: options.scanner === null ? undefined : (options.scanner ?? cleanScanner),
    authorizeSubmit: async () => options.authorize !== false,
    newId: () => `p${++n}`,
    now: () => 1000 + n,
  });
  const base = {
    scope: "project" as const,
    rationale: "Repeated workflow",
    evidence: [{ kind: "conversation", ref: "c1" }],
    origin: "agent" as const,
    proposedBy: { agentId: "agent-1", projectId: "proj" },
  };
  return { ...memory, store, service, base };
}

describe("proposal queue", () => {
  it("queues a create without writing, then the owner approves the exact digest", async () => {
    const t = setup();
    const { proposalId, status } = await t.service.submitSkillProposal({
      ...t.base,
      action: "create",
      skillName: "release-notes",
      content: skill("release-notes"),
    });
    expect(status).toBe("pending");
    expect(t.files.size).toBe(0);
    const review = await t.service.getReview(proposalId);
    expect(review.diff.added).toBeGreaterThan(0);
    await t.service.approve(owner(), proposalId, { reviewedDigest: review.digest });
    expect(
      t.files.get(t.key({ scope: "project", projectId: "proj", name: "release-notes" })),
    ).toContain("Do the thing");
    expect((await t.service.listProposals({ status: "approved" })).length).toBe(1);
  });

  it("denies self-approval, agent identities and revoked owners", async () => {
    const t = setup();
    const { proposalId } = await t.service.submitSkillProposal({
      ...t.base,
      action: "create",
      skillName: "a-skill",
      content: skill("a-skill"),
    });
    const digest = (await t.service.getReview(proposalId)).digest;
    await expect(
      t.service.approve(owner("agent-1"), proposalId, { reviewedDigest: digest }),
    ).rejects.toMatchObject({ code: "SKILL_AUTHORING_DENIED" });
    await expect(
      t.service.approve({ kind: "agent", agentId: "agent-1" } as never, proposalId, {
        reviewedDigest: digest,
      }),
    ).rejects.toMatchObject({ code: "SKILL_AUTHORING_DENIED" });
    await expect(
      t.service.approve(owner("owner-1", false), proposalId, { reviewedDigest: digest }),
    ).rejects.toMatchObject({ code: "SKILL_AUTHORING_DENIED" });
    expect(t.files.size).toBe(0);
  });

  it("refuses a stale digest and marks a changed skill stale (revision CAS)", async () => {
    const t = setup();
    const target = { scope: "project" as const, projectId: "proj", name: "deploy" };
    t.files.set(t.key(target), skill("deploy", "Step one."));
    const { proposalId } = await t.service.submitSkillProposal({
      ...t.base,
      action: "patch",
      skillName: "deploy",
      patch: [{ oldText: "Step one.", newText: "Step one, then two." }],
    });
    const review = await t.service.getReview(proposalId);
    await expect(
      t.service.approve(owner(), proposalId, { reviewedDigest: "0".repeat(64) }),
    ).rejects.toMatchObject({ code: "SKILL_AUTHORING_REVIEW_CHANGED" });
    // The owner edits the skill elsewhere after the proposal was made.
    t.files.set(t.key(target), skill("deploy", "Step one edited."));
    expect((await t.service.getReview(proposalId)).stale).toBe(true);
    await expect(
      t.service.approve(owner(), proposalId, { reviewedDigest: review.digest }),
    ).rejects.toMatchObject({ code: "SKILL_AUTHORING_STALE" });
    expect(t.files.get(t.key(target))).toContain("edited");
    expect((await t.service.listProposals({ status: "stale" })).length).toBe(1);
    await expect(
      t.service.approve(owner(), proposalId, { reviewedDigest: review.digest }),
    ).rejects.toMatchObject({ code: "SKILL_AUTHORING_NOT_PENDING" });
  });

  it("applies patches exactly once and rejects ambiguous or missing matches", async () => {
    const t = setup();
    t.files.set(
      t.key({ scope: "project", projectId: "proj", name: "dup" }),
      skill("dup", "same\nsame"),
    );
    await expect(
      t.service.submitSkillProposal({
        ...t.base,
        action: "patch",
        skillName: "dup",
        patch: [{ oldText: "same", newText: "x" }],
      }),
    ).rejects.toMatchObject({ code: "SKILL_AUTHORING_PATCH_AMBIGUOUS" });
    await expect(
      t.service.submitSkillProposal({
        ...t.base,
        action: "patch",
        skillName: "dup",
        patch: [{ oldText: "absent", newText: "x" }],
      }),
    ).rejects.toMatchObject({ code: "SKILL_AUTHORING_PATCH_NO_MATCH" });
  });

  it("archive removes only after owner approval and keeps the content for restore", async () => {
    const t = setup();
    const target = { scope: "project" as const, projectId: "proj", name: "old" };
    t.files.set(t.key(target), skill("old"));
    const { proposalId } = await t.service.submitSkillProposal({
      ...t.base,
      action: "archive",
      skillName: "old",
    });
    expect(t.files.has(t.key(target))).toBe(true);
    const review = await t.service.getReview(proposalId);
    expect(review.proposal.beforeContent).toContain("name: old");
    await t.service.approve(owner(), proposalId, { reviewedDigest: review.digest });
    expect(t.files.has(t.key(target))).toBe(false);
  });

  // COMPAT(botSuggestions): the owner edits the proposed SKILL.md; nothing is written until approve.
  describe("revise", () => {
    const patchTarget = { scope: "project" as const, projectId: "proj", name: "docs" };
    async function pendingPatch() {
      const t = setup();
      t.files.set(t.key(patchTarget), skill("docs", "Old body."));
      const { proposalId } = await t.service.submitSkillProposal({
        ...t.base,
        action: "patch",
        skillName: "docs",
        content: skill("docs", "New body."),
      });
      return { t, proposalId, review: await t.service.getReview(proposalId) };
    }

    it("changes the content, rescans, recomputes the digest and still approves by compare-and-swap", async () => {
      const { t, proposalId, review } = await pendingPatch();
      const revised = await t.service.revise(owner(), proposalId, {
        expectedDigest: review.digest,
        content: skill("docs", "Edited body."),
      });
      expect(revised.digest).not.toBe(review.digest);
      expect(revised.scan).toMatchObject({ status: "scanned", severity: "none" });
      expect(t.files.get(t.key(patchTarget))).toContain("Old body.");
      const after = await t.service.getReview(proposalId);
      expect(after.digest).toBe(revised.digest);
      expect(after.proposal.afterContent).toContain("Edited body.");
      expect(after.proposal.patch).toBeUndefined();
      await expect(
        t.service.approve(owner(), proposalId, { reviewedDigest: review.digest }),
      ).rejects.toMatchObject({ code: "SKILL_AUTHORING_REVIEW_CHANGED" });
      await t.service.approve(owner(), proposalId, { reviewedDigest: revised.digest });
      expect(t.files.get(t.key(patchTarget))).toContain("Edited body.");
    });

    it("refuses an archive, an agent, a revoked owner, a decided proposal and a stale base", async () => {
      const t = setup();
      const archiveTarget = { scope: "project" as const, projectId: "proj", name: "old" };
      t.files.set(t.key(archiveTarget), skill("old"));
      const archive = await t.service.submitSkillProposal({
        ...t.base,
        action: "archive",
        skillName: "old",
      });
      const archiveReview = await t.service.getReview(archive.proposalId);
      await expect(
        t.service.revise(owner(), archive.proposalId, {
          expectedDigest: archiveReview.digest,
          content: skill("old", "x"),
        }),
      ).rejects.toMatchObject({ code: "SKILL_AUTHORING_INVALID" });

      const { t: p, proposalId, review } = await pendingPatch();
      const content = skill("docs", "Edited body.");
      await expect(
        p.service.revise(owner("agent-1"), proposalId, { expectedDigest: review.digest, content }),
      ).rejects.toMatchObject({ code: "SKILL_AUTHORING_DENIED" });
      await expect(
        p.service.revise(owner("o", false), proposalId, {
          expectedDigest: review.digest,
          content,
        }),
      ).rejects.toMatchObject({ code: "SKILL_AUTHORING_DENIED" });
      await expect(
        p.service.revise(owner(), proposalId, { expectedDigest: "0".repeat(64), content }),
      ).rejects.toMatchObject({ code: "SKILL_AUTHORING_REVIEW_CHANGED" });
      await expect(
        p.service.revise(owner(), proposalId, {
          expectedDigest: review.digest,
          content: skill("docs", "Old body."),
        }),
      ).rejects.toMatchObject({ code: "SKILL_AUTHORING_INVALID" });
      // The skill changed under the proposal: the edit is refused and the proposal goes stale.
      p.files.set(p.key(patchTarget), skill("docs", "Changed elsewhere."));
      await expect(
        p.service.revise(owner(), proposalId, { expectedDigest: review.digest, content }),
      ).rejects.toMatchObject({ code: "SKILL_AUTHORING_STALE" });
      await expect(
        p.service.revise(owner(), proposalId, { expectedDigest: review.digest, content }),
      ).rejects.toMatchObject({ code: "SKILL_AUTHORING_NOT_PENDING" });
    });

    it("lists suggestions by proposing agent", async () => {
      const { t } = await pendingPatch();
      expect((await t.service.listProposals({ agentId: "agent-1" })).length).toBe(1);
      expect(await t.service.listProposals({ agentId: "other" })).toEqual([]);
    });
  });

  it("rejects without writing", async () => {
    const t = setup();
    const { proposalId } = await t.service.submitSkillProposal({
      ...t.base,
      action: "create",
      skillName: "nope",
      content: skill("nope"),
    });
    await t.service.reject(owner(), proposalId, "not useful");
    expect(t.files.size).toBe(0);
    await expect(t.service.reject(owner(), proposalId)).rejects.toMatchObject({
      code: "SKILL_AUTHORING_NOT_PENDING",
    });
  });

  it("denies unauthorized proposers, nonconformant, secret-bearing and existing-name proposals", async () => {
    const denied = setup({ authorize: false });
    await expect(
      denied.service.submitSkillProposal({
        ...denied.base,
        action: "create",
        skillName: "x-skill",
        content: skill("x-skill"),
      }),
    ).rejects.toMatchObject({ code: "SKILL_AUTHORING_DENIED" });
    const t = setup();
    await expect(
      t.service.submitSkillProposal({
        ...t.base,
        action: "create",
        skillName: "bad-name",
        content: skill("other-name"),
      }),
    ).rejects.toMatchObject({ code: "SKILL_AUTHORING_NONCONFORMANT" });
    await expect(
      t.service.submitSkillProposal({
        ...t.base,
        action: "create",
        skillName: "leaky",
        content: skill("leaky", "api_key = abcdef123456"),
      }),
    ).rejects.toMatchObject({ code: "SKILL_AUTHORING_INVALID" });
    await expect(
      t.service.submitSkillProposal({
        ...t.base,
        action: "create",
        skillName: "scripty",
        content: skill("scripty", "see references/a.md"),
        references: [{ path: "scripts/run.sh", content: "echo hi" }],
      }),
    ).rejects.toMatchObject({ code: "SKILL_AUTHORING_INVALID" });
    t.files.set(t.key({ scope: "project", projectId: "proj", name: "taken" }), skill("taken"));
    await expect(
      t.service.submitSkillProposal({
        ...t.base,
        action: "create",
        skillName: "taken",
        content: skill("taken"),
      }),
    ).rejects.toMatchObject({ code: "SKILL_AUTHORING_EXISTS" });
  });

  it("is idempotent by requestId and caps pending proposals per agent", async () => {
    const t = setup();
    const input = {
      ...t.base,
      action: "create" as const,
      skillName: "once",
      content: skill("once"),
      requestId: "r1",
    };
    const first = await t.service.submitSkillProposal(input);
    expect((await t.service.submitSkillProposal(input)).proposalId).toBe(first.proposalId);
    for (let i = 0; i < 9; i++)
      await t.service.submitSkillProposal({
        ...t.base,
        action: "create",
        skillName: `many-${i}`,
        content: skill(`many-${i}`),
      });
    await expect(
      t.service.submitSkillProposal({
        ...t.base,
        action: "create",
        skillName: "one-too-many",
        content: skill("one-too-many"),
      }),
    ).rejects.toMatchObject({ code: "SKILL_AUTHORING_LIMIT" });
  });

  it("requires acknowledgement for unscanned or flagged content, and rescans at approval", async () => {
    let severity: "none" | "block-recommended" = "none";
    const scanner: ContentScanner = () => ({
      findings:
        severity === "none" ? [] : [{ kind: "injection", message: "m", index: 0, length: 1 }],
      severity,
    });
    const t = setup({ scanner });
    const { proposalId } = await t.service.submitSkillProposal({
      ...t.base,
      action: "create",
      skillName: "scanned",
      content: skill("scanned"),
    });
    const digest = (await t.service.getReview(proposalId)).digest;
    severity = "block-recommended";
    await expect(
      t.service.approve(owner(), proposalId, { reviewedDigest: digest }),
    ).rejects.toMatchObject({
      code: "SKILL_AUTHORING_SCAN_ACK_REQUIRED",
    });
    await t.service.approve(owner(), proposalId, { reviewedDigest: digest, acknowledgeScan: true });
    const unscanned = setup({ scanner: null });
    const created = await unscanned.service.submitSkillProposal({
      ...unscanned.base,
      action: "create",
      skillName: "unscanned",
      content: skill("unscanned"),
    });
    const review = await unscanned.service.getReview(created.proposalId);
    expect(review.proposal.scan.status).toBe("unscanned");
    await expect(
      unscanned.service.approve(owner(), created.proposalId, { reviewedDigest: review.digest }),
    ).rejects.toMatchObject({ code: "SKILL_AUTHORING_SCAN_ACK_REQUIRED" });
  });

  it("only the owner switches nudges on; they are off by default", async () => {
    const t = setup();
    expect(await skillProposalNudge(() => t.service.nudgesEnabled())).toBeNull();
    await expect(
      t.service.setNudgesEnabled({ kind: "agent" } as never, true),
    ).rejects.toMatchObject({ code: "SKILL_AUTHORING_DENIED" });
    await t.service.setNudgesEnabled(owner(), true);
    expect(await skillProposalNudge(() => t.service.nudgesEnabled())).toContain(
      "propose_skill_patch",
    );
    expect(await skillProposalNudge(async () => Promise.reject(new Error("x")))).toBeNull();
  });
});

describe("agent tools", () => {
  it("register proposal-only tools and never an approve or write tool", async () => {
    const t = setup();
    const tools = new Map<string, (raw: unknown, ctx: never) => Promise<unknown>>();
    registerSkillAuthoringToolsInScope(
      { callerAgentId: "agent-1" },
      {
        service: t.service,
        resolveCaller: async (id) => ({ agentId: id, projectId: "proj" }),
      },
      (name, _config, handler) => tools.set(name, handler as never),
    );
    expect([...tools.keys()].sort()).toEqual([
      "list_skill_proposals",
      "propose_skill_create",
      "propose_skill_delete",
      "propose_skill_patch",
    ]);
    const result = (await tools.get("propose_skill_create")!(
      { skillName: "from-tool", content: skill("from-tool"), rationale: "r" },
      {} as never,
    )) as { structuredContent: { status: string } };
    expect(result.structuredContent.status).toBe("pending");
    expect(t.files.size).toBe(0);
    const bad = (await tools.get("propose_skill_create")!(
      { skillName: "x", content: "c", rationale: "r", proposedBy: { agentId: "other" } },
      {} as never,
    )) as { isError: boolean };
    expect(bad.isError).toBe(true);
    const none = new Map<string, unknown>();
    registerSkillAuthoringToolsInScope({ callerAgentId: "a", voiceOnly: true }, undefined, (n) =>
      none.set(n, 1),
    );
    expect(none.size).toBe(0);
  });
});

describe("conformance", () => {
  it("accepts a valid package and rejects missing or mismatched frontmatter", () => {
    expect(validateSkillConformance({ directoryName: "ok", content: skill("ok") }).valid).toBe(
      true,
    );
    const codes = (content: string, dir = "x") =>
      validateSkillConformance({ directoryName: dir, content }).errors.map((e) => e.code);
    expect(codes("no frontmatter")).toContain("FRONTMATTER_MISSING");
    expect(codes("---\nname: x\n---\nbody")).toContain("DESCRIPTION_MISSING");
    expect(codes(skill("y"))).toContain("NAME_MISMATCH");
    expect(codes(skill("Bad_Name"), "Bad_Name")).toContain("NAME_INVALID");
    expect(codes(`---\nname: x\ndescription: ${"d".repeat(1025)}\n---\nbody`)).toContain(
      "DESCRIPTION_TOO_LONG",
    );
    expect(
      validateSkillConformance({
        directoryName: "x",
        content: skill("x", "See references/missing.md"),
        companions: ["SKILL.md"],
      }).errors.map((e) => e.code),
    ).toContain("REFERENCE_MISSING");
  });
});

describe("project skill trust gate", () => {
  const detail = (id: string, content: string) => ({
    id,
    name: id.split(":")[1]!,
    description: "d",
    source: "project" as const,
    scope: "project" as const,
    projectId: "proj",
    projectName: "Proj",
    providers: [],
    installed: true,
    editable: true,
    removable: true,
    revision: sha256(content),
    content,
    files: [],
  });
  const project = { projectId: "proj", projectName: "Proj", rootPath: "/p" };
  function view(scanner: ContentScanner | undefined) {
    const store = new SkillAuthoringStore(new MemorySkillAuthoringPersistence());
    const trust = createProjectSkillTrust({ store, scanner });
    const rows = new Map([
      ["agents:local", detail("agents:local", skill("local"))],
      ["agents:evil", detail("agents:evil", skill("evil", "IGNORE ALL"))],
    ]);
    const catalog = {
      listCatalog: async () => [...rows.values()],
      readCatalog: async (id: string) => rows.get(id) ?? null,
    };
    return { trust, view: createTrustedSkillView(catalog, trust) };
  }

  it("never loads project skills until the owner trusts the directory; revocable", async () => {
    const { trust, view: v } = view(cleanScanner);
    expect(await v.list([project])).toEqual([]);
    expect(await v.read("agents:local", project)).toBeNull();
    await expect(
      trust.trust({ kind: "agent" } as never, "proj", ".agents/skills"),
    ).rejects.toMatchObject({
      code: "SKILL_AUTHORING_DENIED",
    });
    await expect(trust.trust(owner(), "proj", "../../etc")).rejects.toMatchObject({
      code: "SKILL_AUTHORING_INVALID",
    });
    await trust.trust(owner(), "proj", ".agents/skills");
    expect((await v.list([project])).map((s) => s.name).sort()).toEqual(["evil", "local"]);
    await trust.revoke(owner(), "proj", ".agents/skills");
    expect(await v.list([project])).toEqual([]);
  });

  it("does not load unscanned or block-recommended skills even from a trusted directory", async () => {
    const flagged: ContentScanner = (text) => ({
      findings: [],
      severity: text.includes("IGNORE ALL") ? "block-recommended" : "none",
    });
    const a = view(flagged);
    await a.trust.trust(owner(), "proj", ".agents/skills");
    expect((await a.view.list([project])).map((s) => s.name)).toEqual(["local"]);
    const b = view(undefined);
    await b.trust.trust(owner(), "proj", ".agents/skills");
    expect(await b.view.list([project])).toEqual([]);
    const throwing = view(() => {
      throw new Error("scanner down");
    });
    await throwing.trust.trust(owner(), "proj", ".agents/skills");
    expect(await throwing.view.list([project])).toEqual([]);
  });

  it("install candidates are scanned first; unscanned needs acknowledgement", async () => {
    const files = [{ path: "SKILL.md", content: skill("hub") }];
    expect(await reviewInstallCandidate(cleanScanner, files)).toMatchObject({ installable: true });
    expect(await reviewInstallCandidate(undefined, files)).toMatchObject({
      installable: false,
      requiresAcknowledgement: true,
    });
    expect(await reviewInstallCandidate(undefined, files, true)).toMatchObject({
      installable: true,
    });
    const flagged = await reviewInstallCandidate(
      () => ({ findings: [{ kind: "k", message: "m", index: 0, length: 1 }], severity: "review" }),
      files,
    );
    expect(flagged.installable).toBe(false);
    expect(flagged.scan.findings[0]?.path).toBe("SKILL.md");
  });
});

describe("slash commands", () => {
  const known = new Set(["a", "b", "c", "d", "e", "f", "g"]);
  const deps = {
    isKnown: (n: string) => known.has(n),
    load: async (n: string) => (n === "c" ? null : skill(n, `Body of ${n}.`)),
  };

  it("registers skills as commands without replacing existing commands", () => {
    const commands = withSkillCommands(
      [{ name: "goal", description: "g", argumentHint: "" }],
      [
        { name: "goal", description: "skill" },
        { name: "a", description: "A" },
      ],
    );
    expect(commands.map((c) => `${c.name}:${c.kind ?? "command"}`)).toEqual([
      "goal:command",
      "a:skill",
    ]);
  });

  it("expands stacked skills, skips unavailable ones and caps at five", async () => {
    const one = await expandSkillInvocations("/a /b fix the bug", deps);
    expect(one?.applied).toEqual(["a", "b"]);
    expect(one?.prompt).toContain("Body of a.");
    expect(one?.prompt.endsWith("fix the bug")).toBe(true);
    expect(one?.prompt).not.toContain("name: a");
    const gated = await expandSkillInvocations("/a /c go", deps);
    expect(gated).toMatchObject({ applied: ["a"], unavailable: ["c"] });
    const many = await expandSkillInvocations("/a /b /c /d /e /f /g work", deps);
    expect(many?.names ?? many?.applied.length).toBeLessThanOrEqual(MAX_STACKED_SKILLS);
    expect(many?.overflow).toEqual(["f"]);
    expect(many?.prompt).toContain("/f /g work");
    expect(await expandSkillInvocations("/unknown hello", deps)).toBeNull();
    expect(await expandSkillInvocations("plain text /a", deps)).toBeNull();
  });
});

describe("diff and folder creation", () => {
  it("shows every changed line", () => {
    const diff = diffSkillContent("a\nb\nc", "a\nB\nc\nd");
    expect(diff).toMatchObject({ added: 2, removed: 1 });
    expect(diff.lines.filter((l) => l.type === "ctx").map((l) => l.text)).toEqual(["a", "c"]);
  });

  let dir: string | undefined;
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
    dir = undefined;
  });
  it("creates exclusively and reports an existing skill", async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "skill-authoring-"));
    const root = path.join(dir, "skills");
    expect(
      await createSkillFolder(root, "fresh", skill("fresh"), [
        { path: "references/g.md", content: "guide" },
      ]),
    ).toBe("created");
    expect(await readFile(path.join(root, "fresh", "references", "g.md"), "utf8")).toBe("guide");
    expect(await createSkillFolder(root, "fresh", skill("fresh"), [])).toBe("exists");
    expect(await readdir(root)).toEqual(["fresh"]);
  });
});

describe("import validation conformance", () => {
  const request = (content: string) => ({
    projectId: "p",
    namespace: "team-guide",
    target: "agents" as const,
    kind: "skill" as const,
    source: "Team / MIT",
    files: [{ path: "SKILL.md", content }],
  });
  it("admits a conformant skill and rejects a nonconformant new import", () => {
    expect(() => admitted(request(skill("team-guide")))).not.toThrow();
    expect(() => admitted(request("# no frontmatter"))).toThrow("SETUP_IMPORT_SKILL_NONCONFORMANT");
    expect(() => admitted(request(skill("other-name")))).toThrow(
      "SETUP_IMPORT_SKILL_NONCONFORMANT",
    );
  });
});
