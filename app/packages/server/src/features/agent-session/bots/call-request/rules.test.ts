import { expect, test } from "vitest";
import { CALL_RULES_MAX, callRulesContext, changeCallRules } from "./rules.js";

test("add and remove keep one copy of each sentence, up to the limit", () => {
  const one = changeCallRules([], "add", "the build fails");
  expect(one).toEqual(["the build fails"]);
  expect(changeCallRules(one, "add", "the build fails")).toEqual(one);
  expect(changeCallRules(one, "remove", "the build fails")).toEqual([]);
  expect(() => changeCallRules(one, "remove", "other")).toThrow("CALL_RULE_NOT_FOUND");
  expect(() => changeCallRules(one, "add", undefined)).toThrow("CALL_RULE_REQUIRED");
  const full = Array.from({ length: CALL_RULES_MAX }, (_, index) => `rule ${index}`);
  expect(() => changeCallRules(full, "add", "one more")).toThrow("CALL_RULES_FULL");
});

test("a Bot without rules is told nothing; with rules it is told each one", () => {
  expect(callRulesContext([])).toBeNull();
  const context = callRulesContext(["the build fails"]);
  expect(context).toContain('- "the build fails"');
  expect(context).toContain("request_call");
});
