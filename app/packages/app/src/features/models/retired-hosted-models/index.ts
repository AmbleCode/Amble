import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";

/**
 * Amble no longer offers hosted models (the Amble Free model and the former Amble AI
 * product). An older host can still publish the `amble-ai` provider, and saved agent
 * settings, schedules and drafts can still name it. The app never shows those entries
 * and never treats a saved reference as an error: the reference silently resolves to the
 * person's default provider.
 *
 * COMPAT(omniroute): OmniRoute was removed on 2026-11-25 (ADR-0246) and is handled the same way:
 * an older host can still publish the `omniroute` provider, and saved selections can name it.
 * Remove `omniroute` after 2027-06-01.
 *
 * COMPAT(lyreWireNames): `lyre-ai` is the v0.1.11 spelling of the same retired provider.
 *
 * COMPAT(retiredHostedModels): the ids below are read-only legacy names. Remove this
 * module after the supported host floor no longer publishes the provider.
 */
export const RETIRED_HOSTED_PROVIDER_IDS: readonly string[] = ["amble-ai", "lyre-ai", "omniroute"];

/** True for a provider id (or `provider/model` reference) that names a retired hosted model. */
export function isRetiredHostedProviderId(provider: string | null | undefined): boolean {
  const id = provider?.trim().toLowerCase();
  if (!id) return false;
  return (
    RETIRED_HOSTED_PROVIDER_IDS.includes(id) ||
    id.startsWith("amble-ai/") ||
    id.startsWith("lyre-ai/") ||
    id.startsWith("omniroute/")
  );
}

/** True when a saved provider or model reference points at the retired hosted offer. */
export function isRetiredHostedSelection(input: {
  provider?: string | null;
  model?: string | null;
}): boolean {
  if (isRetiredHostedProviderId(input.provider)) return true;
  const model = input.model?.trim().toLowerCase();
  return (
    model === "amble-free" ||
    Boolean(model?.startsWith("amble-ai/")) ||
    Boolean(model?.startsWith("lyre-ai/")) ||
    Boolean(model?.startsWith("omniroute/"))
  );
}

/**
 * Drop retired hosted providers (and any provisioned `managed` entry) from a provider
 * snapshot. Returns the same array when nothing is removed so memoised consumers keep
 * their identity.
 */
export function withoutRetiredHostedProviders(
  entries: ProviderSnapshotEntry[] | undefined,
): ProviderSnapshotEntry[] | undefined {
  if (!entries) return entries;
  const kept = entries.filter(
    (entry) => !isRetiredHostedProviderId(entry.provider) && entry.managed !== true,
  );
  return kept.length === entries.length ? entries : kept;
}
