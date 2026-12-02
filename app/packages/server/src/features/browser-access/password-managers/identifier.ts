// Identifier classification for trusted fills.
//
// Portions Copyright (c) 2025 Nous Research (MIT).
// Reimplemented in TypeScript; see README.md in this directory.

export type IdentifierKind = "email" | "phone" | "username";

// Digits with the separators people type a number with ("+48 600 100 200", "(600) 100-200").
// The + may lead, or follow one "(" ("(+48) 600 ..."); nowhere else.
const PHONE = /^(?:\(\s*)?\+?[\d\s().-]+$/;

/** Seven digits at least, so a short numeric handle stays a username. */
export function looksLikePhone(identifier: string): boolean {
  return PHONE.test(identifier) && (identifier.match(/\d/g)?.length ?? 0) >= 7;
}

export function classifyIdentifier(raw: string): IdentifierKind {
  const identifier = raw.trim();
  if (identifier.includes("@")) return "email";
  return looksLikePhone(identifier) ? "phone" : "username";
}

/**
 * What a read-back must match. A site's mask may regroup a phone number, so a phone compares by
 * digit count; anything else compares by length. The identifier itself is filled as typed.
 */
export function readBackExpectation(identifier: string): { kind: IdentifierKind; size: number } {
  const kind = classifyIdentifier(identifier);
  return {
    kind,
    size: kind === "phone" ? (identifier.match(/\d/g)?.length ?? 0) : identifier.length,
  };
}
