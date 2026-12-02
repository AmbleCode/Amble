import {
  LYRE_ROUTING_WARNING_CODES,
  type AmbleRoutingEntry,
  type AmbleRoutingList,
  type AmbleRoutingWarning,
} from "@getpaseo/protocol/amble-routing";
import type { RoutingFailureReason } from "./limit-info.js";

export type CredentialClass = "subscription" | "api-key" | "other";

/** What the host knows about the saved connection behind a list entry. */
export interface RoutingConnection {
  providerId: string;
  /** Opaque id of the service that receives the chat history (consent and policy group). */
  service: string;
  /**
   * Opaque id of the native session owner. Two entries with the same owner can open the chat's
   * current native session without transfer; any other pair needs a Fork.
   */
  sessionOwner: string;
  credentialClass: CredentialClass;
  /**
   * The vendor behind the connection when the host knows it ("openrouter", "github-copilot").
   * Used only for list warnings; absent for everything else.
   */
  vendor?: string;
  available: boolean;
  displayName?: string;
}

export interface PolicyEntryVerdict {
  entryId: string;
  autoRotation: "automatic" | "manual-only";
  note?: string;
}

export interface PolicyEntry {
  entry: AmbleRoutingEntry;
  connection: RoutingConnection;
}

export interface SwitchPolicyInput {
  /** The entry the chat is on now, or null when it is no longer in the list. */
  from: PolicyEntry | null;
  to: PolicyEntry;
  /** Why the chat is leaving `from`; null for a move that is not a failure (return to top). */
  reason: RoutingFailureReason | null;
  /**
   * Entries that hit a rate or usage limit in this request or are cooling down from one now.
   * The rule looks at all of them, so a detour through another service cannot hide a limit.
   */
  limited: readonly PolicyEntry[];
}

export type SwitchPolicyVerdict = { allowed: true } | { allowed: false; note: string };

/**
 * The two owner-pending limit-policy decisions live behind this interface so they can be
 * changed without touching the engine. The defaults follow the October 27 legal research
 * (docs/plan/amble-routing-legal-20261027.md, section 3).
 */
export interface RoutingPolicy {
  /** List-level validation: which entries may be automatic targets at all. */
  evaluateList(input: {
    list: AmbleRoutingList;
    connections: ReadonlyMap<string, RoutingConnection>;
  }): PolicyEntryVerdict[];
  /** Switch-level validation: may the host move this chat from one entry to another now. */
  allowSwitch(input: SwitchPolicyInput): SwitchPolicyVerdict;
  /** Warnings the UI shows for the whole list. They never block saving or switching. */
  listWarnings(input: {
    list: AmbleRoutingList;
    connections: ReadonlyMap<string, RoutingConnection>;
  }): AmbleRoutingWarning[];
}

export interface RoutingPolicyOptions {
  /** At most one subscription login per vendor is an automatic target. Default false. */
  oneSubscriptionPerVendor?: boolean;
  /**
   * After a rate or usage limit, a different login or key of the same vendor is a target only
   * when its entry carries the owner's `separateAccount` attestation ("I own this account and
   * its provider's terms allow me to use it this way"). Default true.
   */
  requireSeparateAccountAttestation?: boolean;
}

/**
 * The shipped defaults, the legal research's recommendation. Flipping a default is a one-line
 * change here; policy.test.ts pins these values and is the only test to update with it.
 */
export const DEFAULT_ROUTING_POLICY_OPTIONS: Required<RoutingPolicyOptions> = {
  oneSubscriptionPerVendor: false,
  requireSeparateAccountAttestation: true,
};

export function createRoutingPolicy(options: RoutingPolicyOptions = {}): RoutingPolicy {
  const oneSubscriptionPerVendor =
    options.oneSubscriptionPerVendor ?? DEFAULT_ROUTING_POLICY_OPTIONS.oneSubscriptionPerVendor;
  const requireAttestation =
    options.requireSeparateAccountAttestation ??
    DEFAULT_ROUTING_POLICY_OPTIONS.requireSeparateAccountAttestation;
  return {
    evaluateList({ list, connections }) {
      const subscriptionVendors = new Set<string>();
      return list.entries.map((entry): PolicyEntryVerdict => {
        const connection = connections.get(entry.providerId);
        if (
          oneSubscriptionPerVendor &&
          connection?.credentialClass === "subscription" &&
          entry.enabled !== false
        ) {
          if (subscriptionVendors.has(connection.service))
            return {
              entryId: entry.id,
              autoRotation: "manual-only",
              note: "Only one subscription login per service switches automatically. Select this one yourself.",
            };
          subscriptionVendors.add(connection.service);
        }
        return { entryId: entry.id, autoRotation: "automatic" };
      });
    },
    allowSwitch({ from, to, reason, limited }) {
      // A different account of the same vendor, after that vendor's own limit, needs the owner's
      // attestation. The same account (same connection or shared login home) is not a new account.
      if (!requireAttestation || to.entry.separateAccount === true) return { allowed: true };
      const limitHit = [...limited];
      if (from && (reason === "rate" || reason === "usage")) limitHit.push(from);
      const blocked = limitHit.some(
        (hit) =>
          hit.connection.service === to.connection.service &&
          hit.connection.sessionOwner !== to.connection.sessionOwner &&
          hit.connection.credentialClass !== "other" &&
          to.connection.credentialClass !== "other",
      );
      return blocked
        ? {
            allowed: false,
            note: "Another account for the same service is used after a limit only when it is marked as a separate account you own.",
          }
        : { allowed: true };
    },
    listWarnings({ list, connections }) {
      return vendorWarnings(list, connections);
    },
  };
}

const VENDOR_WARNINGS: readonly { vendor: string; code: string; message: string }[] = [
  {
    vendor: "openrouter",
    code: LYRE_ROUTING_WARNING_CODES.OPENROUTER_MULTIPLE,
    message:
      "OpenRouter doesn't allow one person to hold multiple accounts. Keys must all belong to the same account.",
  },
  {
    vendor: "github-copilot",
    code: LYRE_ROUTING_WARNING_CODES.COPILOT_MULTIPLE,
    message:
      "GitHub allows one person only one free Copilot account. If these are free accounts, keep only one.",
  },
];

/**
 * The host cannot tell two keys of one OpenRouter account from two accounts, or a free Copilot
 * plan from a paid one, so two or more enabled entries of those vendors only raise a warning.
 */
function vendorWarnings(
  list: AmbleRoutingList,
  connections: ReadonlyMap<string, RoutingConnection>,
): AmbleRoutingWarning[] {
  const warnings: AmbleRoutingWarning[] = [];
  for (const { vendor, code, message } of VENDOR_WARNINGS) {
    const entryIds = list.entries
      .filter(
        (entry) => entry.enabled !== false && connections.get(entry.providerId)?.vendor === vendor,
      )
      .map((entry) => entry.id);
    if (entryIds.length >= 2) warnings.push({ code, message, entryIds });
  }
  return warnings;
}
