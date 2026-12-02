import { useMemo } from "react";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { ConfigurationPreflightReview } from "./panel";
import type { ConfigurationSnapshot, ConfigurationPreflightPort } from "./model";

/** Independent daemon.manage review; never invents an agent/workspace or installs a source. */
export function HostConfigurationPreflight({
  serverId,
  selection,
  draft,
  projectId,
  active = true,
}: {
  serverId: string;
  selection: { kind: ConfigurationSnapshot["kind"]; id: string };
  draft?: ConfigurationSnapshot;
  projectId?: string;
  active?: boolean;
}) {
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "configurationPreflight");
  const { kind, id } = selection;
  const port = useMemo<ConfigurationPreflightPort | null>(
    () =>
      client && connected && supported
        ? {
            inspect: async (snapshot) => {
              const response = await client.inspectConfiguration({
                selection: { kind, id },
                ...(snapshot ? { draft: snapshot } : {}),
                ...(projectId ? { projectId } : {}),
              });
              if (response.selection.kind !== kind || response.selection.id !== id)
                throw new Error("CONFIGURATION_PREFLIGHT_REVIEW_CHANGED");
              return response.result;
            },
          }
        : null,
    [client, connected, supported, kind, id, projectId],
  );
  return (
    <ConfigurationPreflightReview
      key={`${serverId}:${projectId ?? "computer"}:${kind}:${id}`}
      port={port}
      snapshot={draft ?? null}
      selectionKey={`${kind}:${id}`}
      active={active && connected}
    />
  );
}
