// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { SETTINGS_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";

export function describeSandbox(input: { disabled: boolean; launcherReason?: string }): {
  enabled: boolean;
  reason: string;
  code: string | null;
} {
  return {
    enabled: !input.disabled,
    reason:
      input.launcherReason ?? (input.disabled ? "requested by --no-sandbox" : "Chromium default"),
    code: input.disabled ? SETTINGS_DIAGNOSTIC_CODES.LINUX_SANDBOX_DISABLED : null,
  };
}

export function readSandboxStatus(input: {
  platform: string;
  hasNoSandboxSwitch: boolean;
  environment: NodeJS.ProcessEnv;
}) {
  const disabled =
    input.hasNoSandboxSwitch ||
    (input.platform === "linux" && input.environment.PASEO_DESKTOP_SANDBOX_DISABLED === "1");
  return describeSandbox({
    disabled,
    launcherReason:
      input.environment.LYRE_DESKTOP_SANDBOX_REASON ??
      input.environment.PASEO_DESKTOP_SANDBOX_REASON,
  });
}
