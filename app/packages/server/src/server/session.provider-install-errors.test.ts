import { expect, test } from "vitest";
import { providerInstallFailure } from "../features/providers/provider-install/index.js";
import { SessionAuthorization } from "./authorization/index.js";

// Structural base: provider-install request failures are classified by the feature's
// providerInstallFailure, which Session's runProviderInstallRequest emits as the rpc_error.
const failureOf = (error: unknown) => {
  const failure = providerInstallFailure(error);
  return { error: failure.message, code: failure.code };
};

test.each(["BUSY", "CLOSED", "UNAVAILABLE", "REVOKED"])(
  "install request %s preserves its safe code through the session",
  (suffix) => {
    const result = failureOf(new Error(`PROVIDER_INSTALL_${suffix}`));
    expect(result.code).toBe(`PROVIDER_INSTALL_${suffix}`);
    expect(result.error).not.toContain("could not continue");
  },
);

test("unknown request errors are safe and do not claim a connectivity cause", () => {
  const result = failureOf(new Error("private/path token=secret"));
  expect(result.code).toBe("PROVIDER_INSTALL_FAILED");
  expect(result.error).toContain("unknown reason");
  expect(result.error).not.toMatch(/private|secret|connection/);
});

test("app-only and unmanaged sessions still cannot install providers", () => {
  const request = {
    type: "provider.install.start.request",
    requestId: "test",
    providerId: "opencode",
  } as const;
  for (const auth of [
    new SessionAuthorization([]),
    new SessionAuthorization(["workspace.read", "workspace.write"]),
    new SessionAuthorization(["daemon.manage"], true),
  ]) {
    expect(auth.allowsInbound(request)).toBe(false);
  }
  expect(new SessionAuthorization(["daemon.manage"]).allowsInbound(request)).toBe(true);
});
