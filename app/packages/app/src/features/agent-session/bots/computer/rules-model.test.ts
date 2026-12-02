import { describe, expect, it } from "vitest";
import {
  addRule,
  describeRules,
  draftFromPolicy,
  emptyRulesDraft,
  forgetRulesDraft,
  isValidRulePattern,
  moveRule,
  policyInputFromDraft,
  recallRulesDraft,
  rememberRulesDraft,
  removeRule,
  sameDraft,
  toggleRuleKind,
  updateRule,
  validateRules,
  RULE_LIMIT,
  type RulesDraft,
} from "./rules-model";

// Same vectors as the host's evaluator.test.ts "pattern validation".
const ACCEPT = [
  "*",
  "example.com",
  "*.example.com",
  "example.com:8443",
  "*.example.com:443/path/*",
  "example.com/a/b",
  "[::1]",
  "[::1]:8080",
  "127.0.0.1",
  "bücher.example",
];
const REJECT = [
  "",
  "  ",
  "*.com",
  "*.*.example.com",
  "ex*mple.com",
  "example.com:0",
  "example.com:70000",
  "example.com:abc",
  "user@example.com",
  "https://example.com",
  "example.com/a*b/c",
  "*.127.0.0.1",
  "exa mple.com",
  "x".repeat(400),
];

describe("isValidRulePattern", () => {
  it.each(ACCEPT)("accepts %s", (pattern) => expect(isValidRulePattern(pattern)).toBe(true));
  it.each(REJECT)("rejects %j", (pattern) => expect(isValidRulePattern(pattern)).toBe(false));
});

function filled(): RulesDraft {
  let draft = emptyRulesDraft(3);
  draft = addRule(draft, "deny");
  draft = addRule(draft, "allow");
  const [a, b] = draft.rules;
  draft = updateRule(draft, a!.key, { pattern: " Evil.com " });
  return updateRule(draft, b!.key, { pattern: "*.good.com" });
}

describe("draft editing", () => {
  it("adds, updates, reorders and removes rules without mutating the draft", () => {
    const base = filled();
    const [a, b] = base.rules;
    const moved = moveRule(base, b!.key, -1);
    expect(moved.rules.map((rule) => rule.key)).toEqual([b!.key, a!.key]);
    expect(base.rules.map((rule) => rule.key)).toEqual([a!.key, b!.key]);
    expect(moveRule(base, a!.key, -1)).toBe(base);
    expect(moveRule(base, b!.key, 1)).toBe(base);
    expect(moveRule(base, "nope", 1)).toBe(base);
    expect(removeRule(base, a!.key).rules.map((rule) => rule.key)).toEqual([b!.key]);
  });
  it("toggles kinds and trims patterns on the way out", () => {
    const base = filled();
    const first = base.rules[0]!;
    const toggled = toggleRuleKind(base, first.key, "interact");
    expect(toggled.rules[0]!.kinds).toEqual(["navigate"]);
    expect(toggleRuleKind(toggled, first.key, "interact").rules[0]!.kinds).toEqual([
      "navigate",
      "interact",
    ]);
    expect(policyInputFromDraft(base).rules[0]).toEqual({
      effect: "deny",
      kinds: ["navigate", "interact"],
      pattern: "Evil.com",
    });
  });
  it("omits defaults so an untouched draft stays the unchanged default behavior", () => {
    expect(policyInputFromDraft(emptyRulesDraft())).toEqual({ rules: [] });
    const strict = { ...emptyRulesDraft(), defaultEffect: "deny" as const, preview: true };
    expect(policyInputFromDraft(strict)).toEqual({
      rules: [],
      defaultEffect: "deny",
      preview: true,
    });
  });
  it("caps the list at the host limit", () => {
    let draft = emptyRulesDraft();
    for (let index = 0; index < RULE_LIMIT + 3; index += 1) draft = addRule(draft);
    expect(draft.rules).toHaveLength(RULE_LIMIT);
  });
  it("round-trips a host policy including kinds this editor cannot show", () => {
    const draft = draftFromPolicy({
      revision: 7,
      defaultEffect: "deny",
      preview: true,
      rules: [{ effect: "deny", kinds: ["navigate", "download"], pattern: "a.com" }],
    });
    expect(draft.baseRevision).toBe(7);
    expect(draft.rules[0]!.kinds).toEqual(["navigate"]);
    expect(policyInputFromDraft(draft).rules[0]!.kinds).toEqual(["navigate", "download"]);
    expect(sameDraft(draft, draftFromPolicy({ revision: 7, rules: [] }))).toBe(false);
  });
});

describe("validateRules", () => {
  it("accepts a good draft", () => {
    expect(validateRules(filled())).toMatchObject({ valid: true, errors: {} });
  });
  it("flags empty, invalid and duplicate patterns per rule", () => {
    let draft = filled();
    draft = addRule(draft, "deny");
    draft = addRule(draft, "deny");
    draft = addRule(draft, "deny");
    const [, , empty, bad, dup] = draft.rules;
    draft = updateRule(draft, bad!.key, { pattern: "*.com" });
    draft = updateRule(draft, dup!.key, { pattern: "EVIL.com" });
    const result = validateRules(draft);
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual({
      [empty!.key]: "empty",
      [bad!.key]: "invalid",
      [dup!.key]: "duplicate",
    });
  });
  it("a rule with no kinds is invalid", () => {
    let draft = filled();
    const first = draft.rules[0]!;
    draft = updateRule(draft, first.key, { kinds: [] });
    expect(validateRules(draft)).toMatchObject({ valid: false, noKinds: [first.key] });
  });
  it("allow and deny for the same site are not duplicates", () => {
    let draft = filled();
    draft = updateRule(draft, draft.rules[1]!.key, { pattern: "evil.com", effect: "allow" });
    expect(validateRules(draft).valid).toBe(true);
  });
});

describe("drafts and summary", () => {
  it("keeps an unsaved draft per bot until it is forgotten", () => {
    const draft = filled();
    rememberRulesDraft("dot-1", draft);
    expect(recallRulesDraft("dot-1")).toBe(draft);
    expect(recallRulesDraft("dot-2")).toBeNull();
    forgetRulesDraft("dot-1");
    expect(recallRulesDraft("dot-1")).toBeNull();
  });
  it("explains precedence and the default in plain words", () => {
    expect(describeRules(emptyRulesDraft())).toBe("No rules. Sites no rule mentions stay allowed.");
    expect(describeRules({ ...filled(), defaultEffect: "deny" })).toBe(
      "1 block, 1 allow. A block rule always wins over an allow rule. Sites not matched by an allow rule are blocked.",
    );
  });
});
