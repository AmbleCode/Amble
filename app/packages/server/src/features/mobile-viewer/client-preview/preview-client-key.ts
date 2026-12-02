import type { Family } from "../../pairing/client-identity/index.js";

/**
 * Resolve the accounting family and grant id for one preview-lane principal.
 *
 * The lane prefix is assigned by the transport owner, never a request field: a
 * relayed owner/developer principal arrives as `remote:<principalId>`, while a
 * local, direct or relay viewer principal is already a preview grant id. Only a
 * leading `remote:` selects the owner family, so a client-supplied value cannot
 * promote itself to owner accounting.
 *
 * Every preview transport is counted against the pooled per-host cap (D01); a
 * local or direct viewer and a relay viewer share one pool, so a client that also
 * runs a host still consumes exactly one slot.
 */
export function previewClientKey(principalId: string): { family: Family; grantId: string } {
  if (principalId.startsWith("remote:"))
    return { family: "owner", grantId: principalId.slice("remote:".length) };
  return { family: "preview", grantId: principalId };
}
