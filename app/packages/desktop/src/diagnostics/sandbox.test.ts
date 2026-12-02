// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { expect, it } from "vitest";
import { describeSandbox, readSandboxStatus } from "./sandbox";

it("reports a portable fallback independently of the renderer's Node isolation setting", () => {
  expect(
    describeSandbox({
      disabled: true,
      launcherReason: "user namespaces unavailable; no usable SUID helper",
    }),
  ).toEqual({
    enabled: false,
    reason: "user namespaces unavailable; no usable SUID helper",
    code: "LINUX_SANDBOX_DISABLED",
  });
});

it("reports enabled defaults and explicit overrides without a packaged launcher", () => {
  expect(describeSandbox({ disabled: false })).toEqual({
    enabled: true,
    reason: "Chromium default",
    code: null,
  });
  expect(describeSandbox({ disabled: true })).toEqual({
    enabled: false,
    reason: "requested by --no-sandbox",
    code: "LINUX_SANDBOX_DISABLED",
  });
});

it("parses the Linux launcher marker without trusting a reason alone", () => {
  expect(
    readSandboxStatus({
      platform: "linux",
      hasNoSandboxSwitch: false,
      environment: {
        PASEO_DESKTOP_SANDBOX_DISABLED: "1",
        PASEO_DESKTOP_SANDBOX_REASON: "fallback",
      },
    }),
  ).toEqual({ enabled: false, reason: "fallback", code: "LINUX_SANDBOX_DISABLED" });
  expect(
    readSandboxStatus({
      platform: "darwin",
      hasNoSandboxSwitch: false,
      environment: { PASEO_DESKTOP_SANDBOX_DISABLED: "1" },
    }).enabled,
  ).toBe(true);
  expect(
    readSandboxStatus({
      platform: "win32",
      hasNoSandboxSwitch: true,
      environment: {},
    }).enabled,
  ).toBe(false);
});
