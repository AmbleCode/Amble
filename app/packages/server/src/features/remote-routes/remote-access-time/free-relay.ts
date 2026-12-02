/**
 * Free is local and LAN only: a relayed or hub app stream on a Free host is refused before any
 * remote time is reserved or stream opened. Local/IPC and direct LAN are never remote here.
 */
export function freeRelayRefused(
  source: object | undefined,
  isRemote: ((source: object) => boolean) | undefined,
  relayAllowed: ((source: object) => boolean) | undefined,
): boolean {
  if (!source) return false;
  return isRemote?.(source) !== false && relayAllowed?.(source) === false;
}
