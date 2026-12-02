import { describe, expect, it } from "vitest";
import { managerSessionPrincipal } from "./session-principal.js";

const native = { principalId: "owner", isRemote: false, isDeveloper: false, managesDaemon: true };

describe("Native Session Manager principal composition", () => {
  it("omits the native connection namespace from a local Owner durable actor", () => {
    expect(managerSessionPrincipal(native)).toEqual({ localOwner: true });
  });
  it.each([
    { ...native, isRemote: true },
    { ...native, isDeveloper: true },
    { ...native, managesDaemon: false },
    { ...native, principalId: "paired-owner" },
    { ...native, principalId: "local-owner" },
    { ...native, principalId: undefined },
  ])("keeps the real explicit principal instead of granting local authority: %j", (input) => {
    expect(managerSessionPrincipal(input)).toEqual({
      principalId: input.principalId,
      localOwner: false,
    });
  });
});
