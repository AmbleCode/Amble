import { StreamIceServerSchema, type StreamIceServer } from "@getpaseo/protocol/remote-desktop";

export type PreviewRelayIceResult =
  | { status: "ready"; iceServers: StreamIceServer[] }
  | { status: "denied"; code: "PREVIEW_ACCESS_DENIED" | "PREVIEW_ACCESS_UNAVAILABLE" };

/** Provisioning only: callers must retain the paid gate for the entire lease. */
export async function provisionPreviewRelayIce(input: {
  authorized(): Promise<boolean>;
  relayAllowed(): boolean;
  getTurnServers(): Promise<unknown>;
}): Promise<PreviewRelayIceResult> {
  const admitted = async () => {
    try {
      return input.relayAllowed() && (await input.authorized()) && input.relayAllowed();
    } catch {
      return false;
    }
  };
  if (!(await admitted())) return { status: "denied", code: "PREVIEW_ACCESS_DENIED" };
  let servers: unknown;
  try {
    servers = await input.getTurnServers();
  } catch {
    servers = [];
  }
  // Grants, account entitlement and source lifetime can change during the lookup.
  if (!(await admitted())) return { status: "denied", code: "PREVIEW_ACCESS_DENIED" };
  if (!Array.isArray(servers) || servers.length > 8)
    return { status: "denied", code: "PREVIEW_ACCESS_UNAVAILABLE" };
  const iceServers: StreamIceServer[] = [];
  for (const server of servers) {
    const parsed = StreamIceServerSchema.safeParse(server);
    if (!parsed.success) return { status: "denied", code: "PREVIEW_ACCESS_UNAVAILABLE" };
    const urls = Array.isArray(parsed.data.urls) ? parsed.data.urls : [parsed.data.urls];
    if (
      !parsed.data.username ||
      !parsed.data.credential ||
      !urls.every((url) => /^turns?:[^\s]+$/i.test(url))
    )
      return { status: "denied", code: "PREVIEW_ACCESS_UNAVAILABLE" };
    iceServers.push({ ...parsed.data, urls: [...urls] });
  }
  return iceServers.length
    ? { status: "ready", iceServers }
    : { status: "denied", code: "PREVIEW_ACCESS_UNAVAILABLE" };
}
