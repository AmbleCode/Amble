// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  ASK_TTL_MS,
  ApprovalPolicyError,
  ApprovalPolicySettingsSchema,
  MAX_POLICY_FILE_BYTES,
  MAX_RULES_PER_DECISION,
  createApprovalPolicyService,
  createApprovalPolicyStore,
  createDefaultApprovalSettings,
  evaluateApproval,
  isApprovalExpired,
  normalizeSite,
  ruleFromDecision,
  validateRuleValue,
  type ApprovalPolicySettings,
  type ApprovalRule,
  type ApprovalRuleKind,
} from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const NOW = 1_800_000_000_000;
const BASE = createDefaultApprovalSettings();

function settings(overrides: Partial<ApprovalPolicySettings> = {}): ApprovalPolicySettings {
  return ApprovalPolicySettingsSchema.parse({
    mode: overrides.mode ?? BASE.mode,
    allow: overrides.allow ?? BASE.allow,
    block: overrides.block ?? BASE.block,
    revision: overrides.revision ?? BASE.revision,
  });
}

function rule(
  kind: ApprovalRuleKind,
  value: string,
  decision: "allow" | "block",
  id: string,
  createdAt = NOW,
): ApprovalRule {
  return { id, kind, value, decision, createdAt };
}

const attended = (outsideText = false) => ({ attended: true, outsideText });
const unattended = (outsideText = false) => ({ attended: false, outsideText });

const dirs: string[] = [];
async function tempDir(): Promise<string> {
  const dir = await createTempDir("amble-approval-policy-", { cleanup: "manual" });
  dirs.push(dir);
  return dir;
}
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => removeTempDir(dir)));
});

describe("evaluateApproval", () => {
  it("handles ask, auto, and never modes", () => {
    const request = { toolName: "Bash" };
    const ask = evaluateApproval({
      settings: settings({ mode: "ask" }),
      request,
      context: attended(),
      now: NOW,
    });
    expect(ask).toMatchObject({ decision: "ask", reason: "mode_ask", expired: false });
    expect(ask.expiresAt).toBeUndefined();

    const auto = evaluateApproval({
      settings: settings({ mode: "auto" }),
      request,
      context: attended(),
      now: NOW,
    });
    expect(auto).toMatchObject({ decision: "allow", reason: "mode_auto" });

    const never = evaluateApproval({
      settings: settings({ mode: "never" }),
      request,
      context: attended(),
      now: NOW,
    });
    expect(never).toMatchObject({ decision: "allow", reason: "mode_never" });
  });

  it("lets block rules override allow rules and never mode", () => {
    const block = rule("tool", "Bash", "block", "block-bash");
    const allow = rule("tool", "Bash", "allow", "allow-bash");
    const request = { toolName: "Bash" };
    for (const mode of ["ask", "auto", "never"] as const) {
      const result = evaluateApproval({
        settings: settings({ mode, allow: [allow], block: [block] }),
        request,
        context: attended(),
        now: NOW,
      });
      expect(result).toMatchObject({
        decision: "block",
        reason: "block_rule",
        matchedRuleId: "block-bash",
      });
    }
  });

  it("matches only exact tools and exact normalized sites", () => {
    const allowTool = rule("tool", "Bash", "allow", "allow-bash");
    const allowSite = rule("site", "example.com", "allow", "allow-site");
    const allow = evaluateApproval({
      settings: settings({ mode: "ask", allow: [allowTool, allowSite] }),
      request: { toolName: "Bash" },
      context: attended(),
      now: NOW,
    });
    expect(allow).toMatchObject({
      decision: "allow",
      reason: "allow_rule",
      matchedRuleId: "allow-bash",
    });

    for (const toolName of ["bash", "Bash ", "Bash:*", "BashExtra"]) {
      const result = evaluateApproval({
        settings: settings({ mode: "ask", allow: [allowTool] }),
        request: { toolName },
        context: attended(),
        now: NOW,
      });
      expect(result.decision).toBe("ask");
    }

    const site = evaluateApproval({
      settings: settings({ mode: "ask", allow: [allowSite] }),
      request: { toolName: "Read", site: "https://Example.COM/path" },
      context: attended(),
      now: NOW,
    });
    expect(site).toMatchObject({
      decision: "allow",
      reason: "allow_rule",
      matchedRuleId: "allow-site",
    });

    for (const host of ["sub.example.com", "example.com.evil", "notexample.com"]) {
      const result = evaluateApproval({
        settings: settings({ mode: "ask", allow: [allowSite] }),
        request: { toolName: "Read", site: host },
        context: attended(),
        now: NOW,
      });
      expect(result.decision).toBe("ask");
    }
  });

  it("never auto-allows outside text and asks instead of refusing", () => {
    for (const mode of ["ask", "auto", "never"] as const) {
      const result = evaluateApproval({
        settings: settings({ mode }),
        request: { toolName: "Bash" },
        context: attended(true),
        now: NOW,
      });
      expect(result).toMatchObject({ decision: "ask", reason: "outside_text", expired: false });
    }
    const explicitAllow = evaluateApproval({
      settings: settings({ mode: "auto", allow: [rule("tool", "Bash", "allow", "allow-bash")] }),
      request: { toolName: "Bash" },
      context: attended(true),
      now: NOW,
    });
    expect(explicitAllow).toMatchObject({ decision: "allow", reason: "allow_rule" });
    const blocked = evaluateApproval({
      settings: settings({ mode: "never", block: [rule("tool", "Bash", "block", "block-bash")] }),
      request: { toolName: "Bash" },
      context: attended(true),
      now: NOW,
    });
    expect(blocked).toMatchObject({ decision: "block", reason: "block_rule" });
  });

  it("expires unattended asks after 30 minutes", () => {
    const request = { toolName: "Bash" };
    const fresh = evaluateApproval({
      settings: settings({ mode: "ask" }),
      request,
      context: unattended(),
      now: NOW,
    });
    expect(fresh.decision).toBe("ask");
    expect(fresh.expiresAt).toBe(NOW + ASK_TTL_MS);
    expect(ASK_TTL_MS).toBe(30 * 60 * 1000);

    expect(isApprovalExpired(NOW, NOW + ASK_TTL_MS - 1)).toBe(false);
    expect(isApprovalExpired(NOW, NOW + ASK_TTL_MS)).toBe(true);
    expect(isApprovalExpired(Number.NaN, NOW)).toBe(true);

    const existing = evaluateApproval({
      settings: settings({ mode: "ask" }),
      request,
      context: unattended(),
      now: NOW + 60_000,
      askedAt: NOW,
    });
    expect(existing).toMatchObject({ decision: "ask", expired: false });
    expect(existing.expiresAt).toBe(NOW + ASK_TTL_MS);

    const expired = evaluateApproval({
      settings: settings({ mode: "ask" }),
      request,
      context: unattended(),
      now: NOW + ASK_TTL_MS,
      askedAt: NOW,
    });
    expect(expired).toMatchObject({ decision: "ask", expired: true });
    expect(expired.expiresAt).toBe(NOW + ASK_TTL_MS + ASK_TTL_MS);
  });
});

describe("rules", () => {
  it("normalizes sites and rejects wildcard/regex syntax", () => {
    expect(normalizeSite("HTTPS://Example.COM:8443/path")).toBe("example.com");
    expect(normalizeSite(" Example.com/path ")).toBe("example.com");
    expect(normalizeSite("example.com:8080")).toBe("example.com");
    for (const bad of [
      "*.example.com",
      "example?.com",
      "example.com?",
      "a(b|c).com",
      "[a-z].com",
      "example.*",
      "https://example.com/?q=1",
      "ftp://example.com",
      "",
      "exa mple.com",
    ]) {
      expect(normalizeSite(bad)).toBeNull();
    }
  });

  it("validates exact rule values", () => {
    expect(validateRuleValue("tool", "Bash")).toBe(true);
    expect(validateRuleValue("tool", "mcp__server__tool:run")).toBe(true);
    expect(validateRuleValue("site", "example.com")).toBe(true);
    expect(validateRuleValue("site", "Example.com")).toBe(false);
    for (const [kind, value] of [
      ["tool", "Ba*"],
      ["tool", "Bash?"],
      ["tool", "Ba(sh)"],
      ["tool", "Bash "],
      ["site", "*.example.com"],
      ["site", "https://example.com"],
      ["site", "(a|b).com"],
    ] as const) {
      expect(validateRuleValue(kind, value)).toBe(false);
    }
  });

  it("creates canonical allow/block rules from decisions", () => {
    const created = ruleFromDecision({
      kind: "site",
      value: "HTTPS://Example.COM/path",
      decision: "allow",
      createdAt: NOW,
    });
    expect(created).toMatchObject({
      kind: "site",
      value: "example.com",
      decision: "allow",
      createdAt: NOW,
    });
    expect(created.id).toMatch(/^rule_[a-f0-9]{32}$/);
    expect(
      ruleFromDecision({
        kind: "site",
        value: "HTTPS://Example.COM/path",
        decision: "allow",
        createdAt: NOW,
      }).id,
    ).toBe(created.id);

    const block = ruleFromDecision({
      kind: "tool",
      value: "Bash",
      decision: "block",
      id: "custom-block",
      now: NOW,
    });
    expect(block).toEqual({
      id: "custom-block",
      kind: "tool",
      value: "Bash",
      decision: "block",
      createdAt: NOW,
    });

    expect(() =>
      ruleFromDecision({ kind: "tool", value: "Ba*", decision: "allow", createdAt: NOW }),
    ).toThrow(ApprovalPolicyError);
    expect(() =>
      ruleFromDecision({
        kind: "site",
        value: "example.com",
        decision: "allow",
        id: "bad id",
        createdAt: NOW,
      }),
    ).toThrow(ApprovalPolicyError);
  });

  it("enforces rule bounds in the strict settings schema", () => {
    const rules = Array.from({ length: MAX_RULES_PER_DECISION + 1 }, (_, index) =>
      rule("tool", "Tool" + index, "allow", "id" + index),
    );
    expect(
      ApprovalPolicySettingsSchema.safeParse({
        mode: "ask",
        allow: rules,
        block: [],
        revision: BASE.revision,
      }).success,
    ).toBe(false);
    expect(
      ApprovalPolicySettingsSchema.safeParse({
        mode: "ask",
        allow: [],
        block: [],
        revision: BASE.revision,
        extra: true,
      }).success,
    ).toBe(false);
  });
});

describe("approval policy service and store", () => {
  it("persists mutations, bumps revisions, and evaluates from the stored snapshot", async () => {
    const directory = await tempDir();
    let clock = NOW;
    const service = createApprovalPolicyService({
      store: createApprovalPolicyStore(directory),
      now: () => clock,
    });

    const initial = await service.read();
    expect(initial.mode).toBe("ask");
    expect(initial.allow).toEqual([]);
    expect(initial.block).toEqual([]);
    expect(initial.revision).toMatch(/^[a-f0-9]{64}$/);
    await expect(
      service.addRule({ kind: "site", value: "*.example.com", decision: "allow" }),
    ).rejects.toMatchObject({
      code: "APPROVAL_POLICY_INVALID",
    });

    const auto = await service.setMode("auto");
    expect(auto.mode).toBe("auto");
    expect(auto.revision).not.toBe(initial.revision);

    clock += 1000;
    const withAllow = await service.addRule({ kind: "tool", value: "Bash", decision: "allow" });
    expect(withAllow.allow).toHaveLength(1);
    expect(withAllow.allow[0]).toMatchObject({
      kind: "tool",
      value: "Bash",
      decision: "allow",
      createdAt: NOW + 1000,
    });
    expect(withAllow.revision).not.toBe(auto.revision);

    clock += 1000;
    const withBlock = await service.addRule({
      kind: "site",
      value: "Example.COM",
      decision: "block",
    });
    expect(withBlock.block[0]).toMatchObject({
      kind: "site",
      value: "example.com",
      decision: "block",
    });
    expect(withBlock.revision).not.toBe(withAllow.revision);

    const duplicate = await service.addRule({ kind: "tool", value: "Bash", decision: "allow" });
    expect(duplicate.allow).toHaveLength(1);
    expect(duplicate.revision).toBe(withBlock.revision);

    const allowed = await service.evaluate({ request: { toolName: "Bash" }, context: attended() });
    expect(allowed).toMatchObject({ decision: "allow", reason: "allow_rule" });

    const blocked = await service.evaluate({
      request: { toolName: "Read", site: "https://EXAMPLE.com/x" },
      context: attended(),
    });
    expect(blocked).toMatchObject({ decision: "block", reason: "block_rule" });

    const fresh = createApprovalPolicyService({
      store: createApprovalPolicyStore(directory),
      now: () => clock,
    });
    expect(await fresh.read()).toEqual(withBlock);

    clock += 1000;
    const removed = await fresh.removeRule(withBlock.block[0]!.id);
    expect(removed.block).toEqual([]);
    expect(removed.allow).toHaveLength(1);
    expect(removed.revision).not.toBe(withBlock.revision);

    const persisted = JSON.parse(
      await readFile(path.join(directory, "approval-policy.json"), "utf8"),
    );
    expect(persisted).toEqual(removed);
  });

  it("rejects malformed, unknown-field, and oversized files without overwriting them", async () => {
    const directory = await tempDir();
    const file = path.join(directory, "approval-policy.json");
    const store = createApprovalPolicyStore(directory);

    await writeFile(file, "{ not json");
    await expect(store.read()).rejects.toMatchObject({ code: "APPROVAL_POLICY_UNAVAILABLE" });
    await expect(
      store.transact((current) => ({ settings: { ...current, mode: "auto" }, result: undefined })),
    ).rejects.toMatchObject({ code: "APPROVAL_POLICY_UNAVAILABLE" });
    expect(await readFile(file, "utf8")).toBe("{ not json");

    const withUnknown = { ...BASE, extra: true };
    await writeFile(file, JSON.stringify(withUnknown));
    await expect(store.read()).rejects.toMatchObject({ code: "APPROVAL_POLICY_UNAVAILABLE" });

    const mismatched = {
      ...BASE,
      allow: [rule("tool", "Bash", "block", "wrong-bucket")],
    };
    await writeFile(file, JSON.stringify(mismatched));
    await expect(store.read()).rejects.toMatchObject({ code: "APPROVAL_POLICY_UNAVAILABLE" });

    const wildcard = {
      ...BASE,
      allow: [rule("tool", "Ba*", "allow", "wild")],
    };
    await writeFile(file, JSON.stringify(wildcard));
    await expect(store.read()).rejects.toMatchObject({ code: "APPROVAL_POLICY_UNAVAILABLE" });

    await writeFile(file, " ".repeat(MAX_POLICY_FILE_BYTES + 1));
    await expect(store.read()).rejects.toMatchObject({ code: "APPROVAL_POLICY_UNAVAILABLE" });

    const service = createApprovalPolicyService({ store });
    await expect(service.setMode("auto")).rejects.toMatchObject({
      code: "APPROVAL_POLICY_UNAVAILABLE",
    });
  });
});
