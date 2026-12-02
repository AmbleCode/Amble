// Which hosts this device holds an owner pairing for. Relay and direct
// connections authenticate with a password or the relay key; a host paired through
// owner enrollment must connect through the owner transport instead. The registry
// is read once at startup and kept current by enrollment and removal.
const ownerPairedServerIds = new Set<string>();

export function isOwnerPairedHost(serverId: string | undefined): boolean {
  return serverId !== undefined && ownerPairedServerIds.has(serverId);
}

export function setOwnerPairedHost(serverId: string, paired: boolean): void {
  if (paired) ownerPairedServerIds.add(serverId);
  else ownerPairedServerIds.delete(serverId);
}

export function replaceOwnerPairedHosts(serverIds: Iterable<string>): void {
  ownerPairedServerIds.clear();
  for (const serverId of serverIds) ownerPairedServerIds.add(serverId);
}
