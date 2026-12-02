import { useCallback } from "react";
import { Platform } from "react-native";
import { useRouter } from "expo-router";
import { useHosts } from "@/runtime/host-runtime";
import { hostDisplayName } from "@/types/host-connection";
import { RemoteDesktopSection } from "@/features/remote-desktop/remote-app/desktop";

export function DesktopEntry({ serverId }: { serverId: string }) {
  const router = useRouter();
  const open = useCallback(
    () => router.push({ pathname: "/remote-desktop", params: { serverId } }),
    [router, serverId],
  );
  return (
    <RemoteDesktopSection serverId={serverId} onOpen={Platform.OS === "web" ? open : undefined} />
  );
}
export function DesktopLauncher({
  hostIds,
  onOpen,
}: {
  hostIds?: readonly string[];
  onOpen(): void;
}) {
  const hosts = useHosts();
  if (Platform.OS !== "web") return null;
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
