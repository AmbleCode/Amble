import type { AgentModelDefinition } from "./agent-types.js";

/**
 * A Bot's model for its own upkeep turns (reflection and curation), as `provider/model`. Unset
 * means upkeep uses the model the Bot already runs on. It names a model only; it holds no key.
 */
export const AMBLE_UPKEEP_MODEL_LABEL = "amble.upkeep.model";

const MAX_REPLACEMENT_HOPS = 5;

export interface ModelRetirement {
  /** The model that was asked for. */
  from: string;
  /** What takes its place now; null when it retired with no usable replacement. */
  to: string | null;
  retiresAt: string;
}

function find(models: readonly AgentModelDefinition[], id: string): AgentModelDefinition | null {
  return models.find((model) => model.id === id || model.aliases?.includes(id)) ?? null;
}

/** True once a model's retirement time has passed. A missing or unreadable time never retires it. */
export function isModelRetired(
  model: Pick<AgentModelDefinition, "retiresAt">,
  now: number = Date.now(),
): boolean {
  if (!model.retiresAt) return false;
  const at = Date.parse(model.retiresAt);
  return Number.isFinite(at) && at <= now;
}

/**
 * Where a saved model reference goes once its model retires. Follows `replacement` links (a
 * replacement that has itself retired hands on to its own) and stops at a model the catalogue does
 * not list, so a reference is never pointed at something the host cannot run. Returns null when the
 * model is unknown, still current, or not retired yet.
 */
export function resolveModelRetirement(
  models: readonly AgentModelDefinition[] | null | undefined,
  modelId: string | null | undefined,
  now: number = Date.now(),
): ModelRetirement | null {
  const id = modelId?.trim();
  if (!models || !id) return null;
  const first = find(models, id);
  if (!first || !isModelRetired(first, now)) return null;
  const seen = new Set<string>([first.id]);
  let current = first;
  for (let hop = 0; hop < MAX_REPLACEMENT_HOPS; hop += 1) {
    const next = current.replacement ? find(models, current.replacement) : null;
    if (!next || seen.has(next.id) || next.isSelectable === false) break;
    if (!isModelRetired(next, now)) {
      return { from: first.id, to: next.id, retiresAt: first.retiresAt as string };
    }
    seen.add(next.id);
    current = next;
  }
  return { from: first.id, to: null, retiresAt: first.retiresAt as string };
}

/** `provider/model` from a Bot's upkeep label; null when unset or malformed. */
export function parseUpkeepModel(
  value: string | null | undefined,
): { provider: string; model: string } | null {
  const text = value?.trim();
  if (!text || text.length > 300) return null;
  const slash = text.indexOf("/");
  if (slash <= 0 || slash === text.length - 1) return null;
  return { provider: text.slice(0, slash), model: text.slice(slash + 1) };
}

/**
 * The model upkeep turns should use for a Bot running on `provider`, after any retirement remap.
 * Upkeep stays on the Bot's own provider so no history or credential moves to another service;
 * a model on a different provider, or one that retired with no replacement, yields null.
 */
export function resolveUpkeepModel(input: {
  label: string | null | undefined;
  provider: string;
  models: readonly AgentModelDefinition[] | null | undefined;
  now?: number;
}): { model: string; remappedFrom?: string } | null {
  const parsed = parseUpkeepModel(input.label);
  if (!parsed || parsed.provider !== input.provider) return null;
  const retirement = resolveModelRetirement(input.models, parsed.model, input.now);
  if (!retirement) {
    if (input.models && !find(input.models, parsed.model)) return null;
    return { model: parsed.model };
  }
  return retirement.to ? { model: retirement.to, remappedFrom: retirement.from } : null;
}
