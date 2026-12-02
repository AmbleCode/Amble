/** Change to "all" to restore the retained Amble plush and creature artwork. */
export const MASCOT_POOL = "opendots-only" as "opendots-only" | "all";

/** One in this many Dots is a rare creature (the easter-egg set). */
export const RARE_ODDS = 20;
export const COMMON_COUNT = MASCOT_POOL === "opendots-only" ? 4 : 28;
export const RARE_COUNT = MASCOT_POOL === "opendots-only" ? 0 : 8;

export interface MascotPick {
  rare: boolean;
  index: number;
}

// Identity hash. Portions Copyright (c) Atai Barkai (MIT); the active four-character pool restores its mapping.
function identityHash(identity: string): number {
  let hash = 0;
  for (const character of identity) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return hash;
}

// A second, independent hash for the rarity roll, so rarity does not skew the common pick.
function rarityHash(identity: string): number {
  let hash = 2166136261;
  for (const character of identity) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash;
}

/** Stable per identity: the same Dot id always lands on the same character. */
export function pickMascot(identity: string): MascotPick {
  const roll = rarityHash(identity);
  if (RARE_COUNT > 0 && roll % RARE_ODDS === 0)
    return { rare: true, index: (roll >>> 8) % RARE_COUNT };
  return { rare: false, index: identityHash(identity) % COMMON_COUNT };
}
