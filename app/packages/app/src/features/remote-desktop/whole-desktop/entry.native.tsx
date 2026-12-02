import { useCallback } from "react";
import { useRouter } from "expo-router";
import { useHosts } from "@/runtime/host-runtime";
import { hostDisplayName } from "@/types/host-connection";
import { RemoteDesktopSection } from "@/features/remote-desktop/remote-app";

/** Mobile entry uses the same paired-host status and protected desktop route. */
export function DesktopEntry({ serverId }: { serverId: string }) {
  const router = useRouter();
  const open = useCallback(
    () => router.push({ pathname: "/remote-desktop", params: { serverId } }),
    [router, serverId],
  );
  return <RemoteDesktopSection serverId={serverId} onOpen={open} />;
}

export function DesktopLauncher({
  hostIds,
  onOpen,
}: {
  hostIds?: readonly string[];
  onOpen(): void;
}) {
  const hosts = useHosts();
  return (
    <>
      {hosts
        .filter((host) => !hostIds || hostIds.includes(host.serverId))
        .map((host) => (
          <DesktopHostButton
            key={host.serverId}
            serverId={host.serverId}
            label={hostDisplayName(host)}
            onOpen={onOpen}
          />
        ))}
    </>
  );
}

function DesktopHostButton({
  serverId,
  label,
  onOpen,
}: {
  serverId: string;
  label: string;
  onOpen(): void;
}) {
  const router = useRouter();
  const open = useCallback(() => {
    onOpen();
    router.push({ pathname: "/remote-desktop", params: { serverId } });
  }, [onOpen, router, serverId]);
  return (
    <RemoteDesktopSection
      serverId={serverId}
      onOpen={open}
      launcherOnly
      computerName={label}
    />
  );
}
