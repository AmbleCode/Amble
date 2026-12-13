import { describe, expect, it } from "vitest";
import { sharedChatResources } from "@/i18n/resources/shared-chat";
import { SHARE_DURATION_CHOICES, modeSkipsApproval, shareReason, shareTerms } from "./model";

// Spec rules SL-3, SL-4, SL-8 and SL-13 (app/docs/shared-chat.md): what the dialog tells people.
describe("what a link lists", () => {
  it("never mentions running commands for a view-only link", () => {
    expect(shareTerms("view").can).toEqual(["seesHistory"]);
    expect(shareTerms("view").cannot).not.toContain("onlyYouApprove");
  });
  it("warns about commands and says only the person approves for a link that can send", () => {
    expect(shareTerms("send").can).toEqual(["seesHistory", "canRunCommands"]);
    expect(shareTerms("send").cannot).toContain("onlyYouApprove");
  });
  it("lists the secrets warning for both", () => {
    expect(sharedChatResources.en.seesHistory).toMatch(/secrets/);
    for (const mode of ["view", "send"] as const)
      expect(shareTerms(mode).can).toContain("seesHistory");
  });
});

describe("permission modes that skip asking", () => {
  it.each(["Bypass Permissions", "bypassPermissions", "Auto", "Accept Edits", "Full access"])(
    "flags %s",
    (mode) => expect(modeSkipsApproval(mode)).toBe(true),
  );
  it.each(["Always Ask", "Default", "Plan", "", null, undefined])("does not flag %s", (mode) =>
    expect(modeSkipsApproval(mode)).toBe(false),
  );
});

describe("lifetimes offered", () => {
  it("are one hour, one day and seven days, and none is unlimited", () => {
    expect(SHARE_DURATION_CHOICES.map((choice) => choice.ms)).toEqual([
      3_600_000, 86_400_000, 604_800_000,
    ]);
  });
});

it("explains a computer that cannot make view-only links", () => {
  expect(shareReason("WORKSPACE_SHARE_VIEW_ONLY_UNSUPPORTED").key).toBe("viewOnlyUnsupported");
});
