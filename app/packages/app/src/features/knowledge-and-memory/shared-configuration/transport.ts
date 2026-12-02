import type { AgentProfile, MutableDaemonConfig } from "@getpaseo/protocol/messages";
import type { ConfigurationTransport, ProfileSnapshot } from "./model";
import { portableProfiles } from "./document";

export function profileSnapshot(config: MutableDaemonConfig): ProfileSnapshot {
  const metadata = config.sharedAgentProfiles;
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata))
    throw new Error(
      "SHARED_CONFIGURATION_UNSUPPORTED: This host does not support reviewed imports.",
    );
  const { version, revision } = metadata as Record<string, unknown>;
  if (version !== 1 || typeof revision !== "string" || !/^[a-f0-9]{64}$/.test(revision))
    throw new Error(
      "SHARED_CONFIGURATION_UNSUPPORTED: This host does not support reviewed imports.",
    );
  return { revision, profiles: (config.agentProfiles ?? []) as AgentProfile[] };
}

export function configurationTransport(
  capable: boolean,
  read: () => Promise<{ config: MutableDaemonConfig }>,
  patch: (patch: {
    sharedAgentProfilesImport: {
      version: 1;
      expectedRevision: string;
      profiles: ProfileSnapshot["profiles"];
    };
  }) => Promise<MutableDaemonConfig | undefined>,
): ConfigurationTransport | null {
  if (!capable) return null;
  return {
    read: async () => profileSnapshot((await read()).config),
    apply: async (revision, profiles) => {
      const response = await patch({
        sharedAgentProfilesImport: { version: 1, expectedRevision: revision, profiles },
      });
      if (!response) throw new Error("SHARED_CONFIGURATION_DISCONNECTED");
      // An old host could silently discard passthrough fields. Never report success
      // unless its CAS response also carries the expected newer-host metadata.
      const returned = profileSnapshot(response);
      if (
        JSON.stringify(portableProfiles(returned.profiles)) !==
        JSON.stringify(portableProfiles(profiles))
      )
        throw new Error("SHARED_CONFIGURATION_RESULT_MISMATCH");
    },
  };
}
