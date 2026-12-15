import { getDesktopHost } from "@/desktop/host";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";

/**
 * Managing a host's paired devices belongs to the host computer, so only the
 * install that runs the built-in host daemon renders it. A client device — a
 * phone, a browser, or a remote-only session — never does. Presentation only:
 * the host still authorizes every pairing and revocation.
 */
export function usePairDeviceAccessAvailable(): boolean {
  return useLocalDaemonServerId() !== null;
}

/**
 * Whether this install can show the Add a device sheet for a host: its own built-in host, or
 * another one the desktop app is allowed to manage.
 */
export function useCanAddDevice(serverId: string): boolean {
  const localServerId = useLocalDaemonServerId();
  if (localServerId === null) return false;
  return (
    !serverId.trim() ||
    serverId.trim() === localServerId ||
    Boolean(getDesktopHost()?.remoteOwner?.manageHost)
  );
}
