import { describe, expect, it } from "vitest";
import { isLocalOwnerPrincipalId, localOwnerPrincipal } from "./local-owner.js";

describe("local owner principal", () => {
  it("resolves host-stamped local admissions to owner permissions without a Developer grant", () => {
    for (const id of ["owner", "local-owner"]) {
      const principal = localOwnerPrincipal(id);
      expect(principal?.permissions).toContain("daemon.manage");
      expect(principal?.permissions).toContain("workspace.write");
      expect(principal?.developer).toBeUndefined();
    }
  });

  it("does not resolve registered device principals or an absent id", () => {
    expect(localOwnerPrincipal("device-1")).toBeNull();
    expect(localOwnerPrincipal(undefined)).toBeNull();
    expect(isLocalOwnerPrincipalId("owner-2")).toBe(false);
  });
});
