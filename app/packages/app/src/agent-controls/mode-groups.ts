import type { AgentMode } from "@getpaseo/protocol/agent-types";
import { AGENT_PROVIDER_DEFINITIONS } from "@getpaseo/protocol/provider-manifest";

/**
 * A provider declares the modes it always offers. Everything else it reports came
 * from the person using it — for OpenCode, the agents in their own config. The two
 * are worth telling apart in a picker: the declared modes are the contract, the rest
 * is one project's additions.
 */
export interface AgentModeGroups {
  /** Modes this provider declares, in the order it reports them. */
  primary: AgentMode[];
  /** Modes added to this project. Empty when the provider added none. */
  project: AgentMode[];
}

/** The ids this provider declares, which is what separates its own modes from a project's. */
export function primaryAgentModeIds(provider: string): readonly string[] {
  return (
    AGENT_PROVIDER_DEFINITIONS.find((definition) => definition.id === provider)?.modes.map(
      (mode) => mode.id,
    ) ?? []
  );
}

/**
 * Case and punctuation are cosmetic in a mode label, and a discovered id keeps the
 * author's casing (`Build` and `build` are different agents upstream). Compare on
 * what the person reads so two spellings cannot render as one repeated row.
 */
export function normalizeModeLabelKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/gu, "");
}

function isDuplicateOf(
  candidate: AgentMode,
  seenIds: Set<string>,
  seenLabels: Set<string>,
): boolean {
  const labelKey = normalizeModeLabelKey(candidate.label ?? candidate.id);
  return seenIds.has(candidate.id) || seenLabels.has(labelKey);
}

function withoutDuplicates(modes: readonly AgentMode[]): AgentMode[] {
  const seenIds = new Set<string>();
  const seenLabels = new Set<string>();
  const unique: AgentMode[] = [];
  for (const mode of modes) {
    if (isDuplicateOf(mode, seenIds, seenLabels)) continue;
    seenIds.add(mode.id);
    seenLabels.add(normalizeModeLabelKey(mode.label ?? mode.id));
    unique.push(mode);
  }
  return unique;
}

/**
 * Splits a provider's reported modes into the ones it declares and the ones this
 * project added, dropping any repeat of a declared mode. A provider that declares
 * none of what it reported has no primary group to contrast against, so everything
 * lands in `project` and the caller renders one undifferentiated list.
 */
export function partitionAgentModes(input: {
  provider: string;
  modes: readonly AgentMode[];
}): AgentModeGroups {
  const declared = new Set(primaryAgentModeIds(input.provider));
  const deduped = withoutDuplicates(input.modes);

  if (declared.size === 0 || !deduped.some((mode) => declared.has(mode.id))) {
    return { primary: [], project: deduped };
  }

  const primary: AgentMode[] = [];
  const project: AgentMode[] = [];
  for (const mode of deduped) {
    if (declared.has(mode.id)) {
      primary.push(mode);
    } else {
      project.push(mode);
    }
  }
  return { primary, project };
}

/**
 * The row a group heading belongs above: the first of that group a filter left
 * standing. Null when nothing of the group survived, so a search that matched only
 * the provider's own modes shows no heading over them.
 */
export function findModeGroupHeadingId(
  options: readonly { id: string }[],
  groupIds: ReadonlySet<string>,
): string | null {
  return options.find((option) => groupIds.has(option.id))?.id ?? null;
}
