import { describe, expect, it } from "vitest";
import { approvalScopesFor, permissionResponseFor } from "./permission-scopes.js";

const session = { type: "addRules", destination: "session", rules: [{ toolName: "Bash" }] };
const remembered = {
  type: "addRules",
  destination: "localSettings",
  rules: [{ toolName: "Bash" }],
};

describe("approval scopes follow the provider's own suggestions", () => {
  it("offers only once when the provider suggested nothing", () => {
    expect(approvalScopesFor({})).toEqual(["once"]);
    expect(approvalScopesFor({ suggestions: [{ type: "addRules" }] })).toEqual(["once"]);
  });
  it("offers session and always from named destinations", () => {
    expect(approvalScopesFor({ suggestions: [session, remembered] })).toEqual([
      "once",
      "session",
      "always",
    ]);
  });
  it("applies only the matching suggestions", () => {
    const request = { suggestions: [session, remembered] };
    expect(permissionResponseFor("approved", request)).toEqual({ behavior: "allow" });
    expect(permissionResponseFor("approved_session", request)).toEqual({
      behavior: "allow",
      updatedPermissions: [session],
    });
    expect(permissionResponseFor("approved_always", request)).toEqual({
      behavior: "allow",
      updatedPermissions: [remembered],
    });
    expect(permissionResponseFor("denied", request)).toMatchObject({ behavior: "deny" });
  });
});
