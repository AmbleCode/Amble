import { describe, expect, it } from "vitest";
import { TOOL_APPROVAL_RULES_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import {
  approvalRulesStatus,
  canEditRules,
  failureKey,
  parseTestArgs,
  saveExpiredKey,
  sortRules,
} from "./model";

describe("tool approval rules model", () => {
  it("lists the strictest rules first and keeps each kind alphabetical", () => {
    expect(
      sortRules([
        { rule: "b", verb: "allow" },
        { rule: "z", verb: "deny" },
        { rule: "a", verb: "ask" },
        { rule: "a", verb: "allow" },
        { rule: "c", verb: "deny" },
      ]),
    ).toEqual([
      { rule: "c", verb: "deny" },
      { rule: "z", verb: "deny" },
      { rule: "a", verb: "ask" },
      { rule: "a", verb: "allow" },
      { rule: "b", verb: "allow" },
    ]);
  });

  it("reads dry-run arguments as name=value lines", () => {
    expect(parseTestArgs("")).toEqual({});
    expect(parseTestArgs("to = a@b.example\n\ncommand=git status = ok")).toEqual({
      to: "a@b.example",
      command: "git status = ok",
    });
    expect(parseTestArgs("not an argument")).toBeNull();
    expect(parseTestArgs("1bad=x")).toBeNull();
  });

  it("changes rules only while the saved file can be read", () => {
    expect(canEditRules(null)).toBe(false);
    expect(canEditRules("unreadable")).toBe(false);
    expect(canEditRules("missing")).toBe(true);
    expect(canEditRules("ok")).toBe(true);
    expect(approvalRulesStatus(null, false)).toBe("loading");
    expect(approvalRulesStatus("ok", true)).toBe("failed");
    expect(approvalRulesStatus("unreadable", false)).toBe("unreadable");
    expect(approvalRulesStatus("missing", false)).toBe("ready");
  });

  it("maps host refusals and save outcomes to copy", () => {
    expect(failureKey(TOOL_APPROVAL_RULES_DIAGNOSTIC_CODES.INVALID)).toBe(
      "toolApprovalRules.status.invalid",
    );
    expect(failureKey(TOOL_APPROVAL_RULES_DIAGNOSTIC_CODES.SAVE_FAILED)).toBe(
      "toolApprovalRules.status.saveFailed",
    );
    expect(failureKey(undefined)).toBe("toolApprovalRules.status.failed");
    expect(saveExpiredKey("already_covered")).toBe(
      "toolApprovalRules.expired.status.already_covered",
    );
  });
});
