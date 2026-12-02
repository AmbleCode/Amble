/**
 * Mapping a permission mode onto another service's modes when a routed chat forks to it.
 *
 * Mode ids are service-specific, so the closest equivalent is chosen by how much the mode asks
 * before acting. A switch must never leave the chat with fewer approvals than it had, and must
 * never fall back to the service's own default (which may be broader).
 */
export interface ModeCandidate {
  id: string;
  /** The provider's own risk tier ("planning", "moderate", "dangerous"), when it gives one. */
  colorTier?: string | undefined;
}

/** 4 = never acts without a plan or is read-only ... 1 = acts freely. Null = unknown. */
export function modeRestrictiveness(mode: ModeCandidate): number | null {
  const id = mode.id.toLowerCase();
  // Copilot's adapter writes allow_all=on for both Allow All and the legacy autopilot URI.
  if (
    id === "allow-all" ||
    id === "https://agentclientprotocol.com/protocol/session-modes#autopilot"
  )
    return 1;
  if (id === "https://agentclientprotocol.com/protocol/session-modes#agent") return 3;
  if (id === "https://agentclientprotocol.com/protocol/session-modes#plan") return 4;
  // Claude denies tools without prior approval in dontAsk; it does not bypass checks.
  if (id === "dontask") return 3;
  if (/bypass|full[-_ ]?access|yolo|danger|unrestricted|never[-_ ]?ask|no[-_ ]?approval/.test(id))
    return 1;
  if (/accept[-_ ]?edits|auto[-_ ]?edit|workspace[-_ ]?write|^auto$|auto[-_ ]?review/.test(id))
    return 2;
  if (/read[-_ ]?only|^plan$|(^|[-_ ])plan([-_ ]|$)/.test(id)) return 4;
  if (/^default$|(^|[-_ ])ask|on[-_ ]?request|suggest|untrusted|manual|confirm/.test(id)) return 3;
  const tier = mode.colorTier?.toLowerCase();
  if (tier === "dangerous") return 1;
  if (tier === "moderate") return 2;
  if (tier === "safe") return 3;
  if (tier === "planning") return 4;
  return null;
}

export type ModeChoice = { kind: "keep" } | { kind: "set"; modeId: string } | { kind: "unmapped" };

/**
 * `current` is the chat's mode on the service it is leaving. With no mode there is nothing to
 * preserve ("keep"). Otherwise the least permissive target mode that is at least as restrictive is
 * chosen. If the target has no such mode, or none recognisable, the switch must not happen
 * ("unmapped"): a chat never ends up with fewer approvals than it had.
 */
export function chooseSafeMode(
  current: ModeCandidate | null,
  available: readonly ModeCandidate[],
): ModeChoice {
  if (!current) return { kind: "keep" };
  const wanted = modeRestrictiveness(current) ?? 3;
  const atLeast = available.flatMap((mode) => {
    const rank = modeRestrictiveness(mode);
    return rank !== null && rank >= wanted ? [{ id: mode.id, rank }] : [];
  });
  if (atLeast.length === 0) return { kind: "unmapped" };
  const closest = atLeast.reduce((best, mode) => (mode.rank < best.rank ? mode : best));
  return { kind: "set", modeId: closest.id };
}
