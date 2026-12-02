import type { MutableDaemonConfig } from "@getpaseo/protocol/messages";

/** Saved launch arguments belong to the host Owner, including on config pushes. */
export function projectToolConfigForRecipient(
  config: MutableDaemonConfig,
  canManage: boolean,
): MutableDaemonConfig {
  if (canManage || !config.remoteDesktop?.streamApps) return config;
  return {
    ...config,
    remoteDesktop: {
      ...config.remoteDesktop,
      streamApps: config.remoteDesktop.streamApps.map(({ projectLaunch: _profile, ...app }) => app),
    },
  };
}
