import { canonicalAmbleLinkScheme } from "@getpaseo/protocol/amble-link-scheme";

/**
 * The local QR: a same-network invitation. It carries `#invite=`, so every reader that also takes
 * shared-app invitations has to ask this first. Keep this module free of React and native imports.
 */
export function isLocalPairingLink(raw: string): boolean {
  return canonicalAmbleLinkScheme(raw.trim()).startsWith("amble://owner-lan#invite=");
}
