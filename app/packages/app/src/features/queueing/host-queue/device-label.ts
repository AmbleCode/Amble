import Constants from "expo-constants";
import { Platform } from "react-native";
import { getDesktopHost } from "@/desktop/host";
import {
  HOST_DISPLAY_NAME_FALLBACK,
  resolveHostDisplayName,
  type HostDisplayNameSource,
} from "@/hosts/host-display-name";

function label(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  return (
    [...value]
      .filter((c) => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127)
      .join("")
      .trim()
      .slice(0, 64) || fallback
  );
}

function savedLocalName(
  status: object,
  localHostForServerId?: (serverId: string) => HostDisplayNameSource | undefined,
): string | null {
  if (!("serverId" in status) || typeof status.serverId !== "string") return null;
  const savedHost = localHostForServerId?.(status.serverId);
  if (!savedHost) return null;
  const name = resolveHostDisplayName({ ...savedHost, serverId: status.serverId });
  return name === HOST_DISPLAY_NAME_FALLBACK ? null : label(name, "Desktop");
}

/** Originating installation only: never use the connected remote host's name. */
export function createQueueDeviceLabelSource(
  localHostForServerId?: (serverId: string) => HostDisplayNameSource | undefined,
): () => Promise<string> {
  // Cache only the local daemon identity. The saved display name is read again
  // for each publication, so a later rename follows the existing host-name owner.
  let statusPromise: Promise<unknown> | null = null;
  return async () => {
    if (Platform.OS !== "web") return label(Constants.deviceName, "Mobile");
    const desktop = getDesktopHost();
    if (!desktop) return label(Constants.deviceName, "Browser");
    try {
      statusPromise ??= Promise.resolve(desktop.invoke?.("desktop_daemon_status"));
      const status = await statusPromise;
      if (status && typeof status === "object") {
        // A stopped daemon can return a partial status. Probe again on the next
        // publication so its eventual identity can resolve the saved name.
        if (!("serverId" in status) || typeof status.serverId !== "string" || !status.serverId)
          statusPromise = null;
        const savedName = savedLocalName(status, localHostForServerId);
        if (savedName) return savedName;
        if ("hostname" in status) return label(status.hostname, "Desktop");
      } else statusPromise = null;
    } catch {
      // A missing/stopped local daemon must not prevent queuing for another host.
      statusPromise = null;
    }
    return "Desktop";
  };
}

export async function getQueueDeviceLabel(
  localHostForServerId?: (serverId: string) => HostDisplayNameSource | undefined,
): Promise<string> {
  return createQueueDeviceLabelSource(localHostForServerId)();
}
