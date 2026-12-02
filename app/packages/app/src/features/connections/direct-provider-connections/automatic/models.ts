import { nativeAccountGroupLabel } from "@getpaseo/protocol/native-cli-accounts";
import {
  selectAutomaticKeys,
  type AutomaticKeySelection,
} from "@getpaseo/protocol/automatic-key-selection";
import { orderAutomaticKeys } from "@getpaseo/protocol/agent-labels";
import { directKeySource } from "@getpaseo/protocol/direct-key-sources";
import { distinctSwitchingProviders } from "@getpaseo/protocol/provider-switching";
import { orderForDisplay } from "../computer-order/model";
import { modelSwitchingSource as providerSwitchingSource } from "./connections";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";

const PREFIX = "automatic-key-source:";

export function automaticKeySource(id: string): string | null {
  return id.startsWith(PREFIX) ? id.slice(PREFIX.length) : null;
}

/**
 * Amble-created sign-in copies use the host's `cli-account-` provider prefix. A CLI's
 * own logged-in provider keeps its normal id, so it stays a valid automatic entry.
 */
export function isManagedSignInAccount(entry: Pick<ProviderSelectorProvider, "id">): boolean {
  return entry.id.startsWith("cli-account-");
}

/** A presentation-only provider. Its rows still select a real host-owned key. */
export function buildAutomaticKeyProviders(
  providers: readonly ProviderSelectorProvider[],
  order: readonly string[],
  label: string,
  accountLabel = label,
  selection?: AutomaticKeySelection | null,
): ProviderSelectorProvider[] {
  const sources = new Set(providers.flatMap((entry) => providerSwitchingSource(entry) ?? []));
  return [...sources].flatMap((source) => {
    const keys = distinctSwitchingProviders(
      selectAutomaticKeys(
        orderAutomaticKeys(
          providers.filter((entry) => providerSwitchingSource(entry) === source),
          orderForDisplay(order),
        ),
        source,
        selection,
      ),
    );
    // Keep an edited pool reachable even after its last account is removed.
    if (keys.length < 2 && !Object.hasOwn(selection ?? {}, source)) return [];
    const id = `${PREFIX}${source}`;
    const nativeGroup = source.startsWith("cli:") || source.startsWith("connections:");
    const automaticLabel = `${switchingSourceLabel(source)} · ${nativeGroup ? accountLabel : label}`;
    const modelSelection = automaticSelection(keys, id, source, automaticLabel);
    return [
      {
        id,
        label: automaticLabel,
        iconProvider: nativeGroup ? source.split(":")[1] : source,
        modelSelection,
      },
    ];
  });
}

function switchingSourceLabel(source: string): string {
  if (source.startsWith("cli:") || source.startsWith("connections:"))
    return nativeAccountGroupLabel(source).replace(/ accounts$/, "");
  if (source === "codex") return "Codex";
  return directKeySource(source)?.label ?? source;
}
function hasSharedModel(keys: ProviderSelectorProvider[], modelId: string): boolean {
  return keys.every(
    (key) =>
      key.modelSelection.kind === "models" &&
      key.modelSelection.rows.some((row) => row.modelId === modelId),
  );
}
function automaticSelection(
  keys: ProviderSelectorProvider[],
  id: string,
  source: string,
  label: string,
): ProviderSelectorProvider["modelSelection"] {
  const failed = keys.find((key) => key.modelSelection.kind === "error");
  if (failed?.modelSelection.kind === "error")
    return {
      ...failed.modelSelection,
      message: `${failed.label}: ${failed.modelSelection.message}`,
    };
  if (keys.some((key) => key.modelSelection.kind === "loading")) return { kind: "loading" };
  const first = keys[0];
  const rows = [];
  if (first?.modelSelection.kind === "models") {
    for (const row of first.modelSelection.rows) {
      if (row.modelId && hasSharedModel(keys, row.modelId))
        rows.push({
          ...row,
          provider: id,
          favoriteKey: `${id}:${row.modelId}`,
          providerLabel: label,
          iconProvider: source.includes(":") ? source.split(":")[1] : source,
        });
    }
  }
  return { kind: "models", rows };
}
