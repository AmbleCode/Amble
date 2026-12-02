import { findExecutable } from "../../../executable-resolution/executable-resolution.js";
import {
  createProviderEnv,
  resolveProviderLaunch,
  type ProviderRuntimeSettings,
} from "../../../server/agent/provider-launch-config.js";

/** Discover the configured launcher without starting the provider, login or inference. */
export async function checkProviderInstallation(
  defaultBinary: string,
  settings?: ProviderRuntimeSettings,
): Promise<boolean> {
  const launch = await resolveProviderLaunch({
    defaultBinary,
    commandConfig: settings?.command,
  });
  return Boolean(
    await findExecutable(launch.command, {
      env: createProviderEnv({ runtimeSettings: settings }),
      probe: false,
    }),
  );
}
