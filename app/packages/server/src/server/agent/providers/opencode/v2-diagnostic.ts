import {
  checkProviderLaunchAvailable,
  resolveProviderLaunch,
  type ProviderRuntimeSettings,
} from "../../provider-launch-config.js";
import {
  buildBinaryDiagnosticRows,
  buildCommandResolutionDiagnosticRows,
  formatProviderDiagnostic,
  formatProviderDiagnosticError,
} from "../diagnostic-utils.js";

export async function openCodeV2Diagnostic(settings?: ProviderRuntimeSettings) {
  if (settings?.env?.AMBLE_OPENCODE_ACCOUNT_HOME)
    return {
      diagnostic:
        "OpenCode native account diagnostics are redacted. Check the account setup on this host.",
    };
  try {
    const launch = await resolveProviderLaunch({
      commandConfig: settings?.command,
      defaultBinary: "opencode",
    });
    launch.env = settings?.env;
    const availability = await checkProviderLaunchAvailable(launch);
    return {
      diagnostic: formatProviderDiagnostic("OpenCode", [
        ...(await buildCommandResolutionDiagnosticRows(launch, { knownBinaryNames: ["opencode"] })),
        ...(await buildBinaryDiagnosticRows(launch, availability, {
          versionCommand: {
            command: availability.resolvedPath ?? launch.command,
            args: [...launch.args, "--version"],
            env: settings?.env,
          },
        })),
        { label: "Auth", value: "Not checked. Check account setup on this host." },
      ]),
    };
  } catch (error) {
    return { diagnostic: formatProviderDiagnosticError("OpenCode", error) };
  }
}
