/** Read the live daemon handshake; a replicated UI store can lag a capability refresh. */
export function mayUseHostedRtc(
  client: {
    isConnected: boolean;
    getLastServerInfoMessage(): {
      features?: { previewRtcLan?: boolean; previewRtcRelay?: boolean; previewRendered?: boolean };
    } | null;
  } | null,
): boolean {
  return (
    client?.isConnected === true &&
    (client.getLastServerInfoMessage()?.features?.previewRtcLan === true ||
      client.getLastServerInfoMessage()?.features?.previewRtcRelay === true)
  );
}

/** A preview lease on an older host would fail with a misleading access denial. */
export function mayUseHostedRendered(
  client: {
    isConnected: boolean;
    getLastServerInfoMessage(): {
      features?: { previewRendered?: boolean; previewRtcLan?: boolean };
    } | null;
  } | null,
): boolean {
  return (
    client?.isConnected === true &&
    client.getLastServerInfoMessage()?.features?.previewRendered === true
  );
}
