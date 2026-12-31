/** A part of a Bot that did not load for a turn. */
export type BotMissingPart = { kind: "skill"; name: string } | { kind: "skills" | "rules" };

/** The line in the chat saying what the Bot goes on without; null when nothing is missing. */
export function botMissingPartsNote(parts: readonly BotMissingPart[]): string | null {
  const names = parts.flatMap((part) => (part.kind === "skill" ? [part.name] : []));
  const without: string[] = [];
  if (parts.some((part) => part.kind === "rules")) without.push("the rules it learned");
  if (parts.some((part) => part.kind === "skills")) without.push("its skills");
  else if (names.length) without.push(`these skills: ${names.join(", ")}`);
  if (!without.length) return null;
  return `Answering without ${without.join(" and ")}, because they did not load. Check them on the Bot's page.`;
}
