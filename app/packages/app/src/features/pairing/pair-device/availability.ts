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
