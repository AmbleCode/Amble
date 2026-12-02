import { isLoopbackEndpoint } from "@/types/host-connection";

// A console observation is eligible only from a host on this computer. Relay, SSH
// and LAN connections are private-remote and never collect (same rule the visual
// source editor applies to its host).
export function isLocalPreviewHost(
  snapshot: {
    connectionStatus: string;
    activeConnection: { type: string; endpoint: string } | null;
  } | null,
): boolean {
  const connection = snapshot?.activeConnection;
  if (snapshot?.connectionStatus !== "online" || !connection) return false;
  if (connection.type === "directSocket" || connection.type === "directPipe") return true;
  return connection.type === "directTcp" && isLoopbackEndpoint(connection.endpoint);
}
