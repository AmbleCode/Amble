import { useCallback, useMemo, useState } from "react";
import type { AgentProfile } from "@getpaseo/protocol/messages";
import Share2 from "lucide-react-native/icons/share-2";
import { Button } from "@/components/ui/button";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostRuntimeIsConnected, useHostRuntimeSnapshot } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { SharedConfigurationSheet } from "./sheet";
import { configurationTransport, profileSnapshot } from "./transport";

// Profiles are supplied by the existing Agent profiles public owner. This action
// does not create a parallel profile store or mutate through its ordinary editor.
export function SharedConfigurationAction({
  serverId,
  profiles,
  iconOnly = false,
}: {
  serverId: string;
  profiles: readonly AgentProfile[] | null;
  /** Compact headers keep the accessible name but show only the glyph. */
  iconOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const runtime = useHostRuntimeSnapshot(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const { config, patchConfig } = useDaemonConfig(serverId);
  const advertised = useSessionStore((state) => {
    const features = state.sessions[serverId]?.serverInfo?.features;
    return features?.sharedAgentProfilesCas === true;
  });
  const supported = useMemo(() => {
    try {
      return advertised && Boolean(config && profileSnapshot(config));
    } catch {
      return false;
    }
  }, [advertised, config]);
  const transport = useMemo(
    () =>
      connected && runtime?.client
        ? configurationTransport(supported, () => runtime.client!.getDaemonConfig(), patchConfig)
        : null,
    [connected, runtime?.client, supported, patchConfig],
  );
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <Button
        variant="outline"
        leftIcon={Share2}
        onPress={show}
        disabled={!profiles}
        accessibilityLabel="Share or import profiles"
        testID="agent-profiles-shared-configuration"
      >
        {iconOnly ? undefined : "Share or import profiles"}
      </Button>
      {open ? (
        <SharedConfigurationSheet
          key={`${serverId}:${runtime?.clientGeneration ?? 0}`}
          profiles={profiles ?? []}
          transport={transport}
          onClose={close}
        />
      ) : null}
    </>
  );
}
