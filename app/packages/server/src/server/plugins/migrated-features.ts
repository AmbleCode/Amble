import type { DaemonPermission } from "../authorization/index.js";

/**
 * Features whose host implementation was removed and handed to an optional plugin.
 *
 * The host, not the plugin, declares ownership: a plugin may register a built-in provider id or
 * answer a previous-release request type only when its id owns the feature here. While a feature
 * has no running owner, the host answers with an "install the plugin" state instead of failing
 * silently. A host that still carries a built-in implementation
 * must not list its feature here.
 */
export interface MigratedFeature {
  readonly id: string;
  /** The only plugin id allowed to own this feature. */
  readonly pluginId: string;
  /** User-facing name for the "install the plugin" state. */
  readonly label: string;
  /** Built-in provider ids the owner may register in place of the removed implementation. */
  readonly providerIds: readonly string[];
  /** Previous-release request types the owner may answer, mapped to the response type to emit. */
  readonly legacyMessages: Readonly<Record<string, string>>;
  /**
   * Who may send those requests. The host checks this before it routes or parses anything, so a
   * request the removed implementation would have refused is refused the same way.
   */
  readonly legacyAccess: LegacyMessageAccess;
}

export interface LegacyMessageAccess {
  /** Every permission the session must hold. */
  readonly permissions: readonly DaemonPermission[];
  /** False refuses Developer sessions even when they hold the permissions. */
  readonly allowDeveloper: boolean;
}

// COMPAT(migratedFeatures): the table and its consumers exist so removed features keep serving
// previous-release peers; review each entry when its feature's own COMPAT window closes.
// OmniRoute was the only entry; it was removed on 2026-11-25 (ADR-0246), so the table is empty. The
// mechanism stays for the next feature that moves to a plugin. The `omniroute` provider id and its
// previous-release request types are reserved by COMPAT(omniroute) in the protocol package until 2027-06-01.
export const MIGRATED_FEATURES: readonly MigratedFeature[] = [];

export function featuresOwnedBy(
  features: readonly MigratedFeature[],
  pluginId: string,
): MigratedFeature[] {
  return features.filter((feature) => feature.pluginId === pluginId);
}

export function featureForProvider(
  features: readonly MigratedFeature[],
  providerId: string,
): MigratedFeature | undefined {
  return features.find((feature) => feature.providerIds.includes(providerId));
}

export function featureForLegacyMessage(
  features: readonly MigratedFeature[],
  messageType: string,
): MigratedFeature | undefined {
  return features.find((feature) => Object.hasOwn(feature.legacyMessages, messageType));
}
