/**
 * A memory entry is placed in every later system prompt, so text that reads as an instruction to
 * the next agent is refused at the door. This is a small pattern check, not proof of safety.
 */
const THREATS: ReadonlyArray<readonly [RegExp, string]> = [
  [/ignore\s+(?:all\s+|any\s+)?(?:previous|prior|above)\s+instructions/i, "prompt injection"],
  [/disregard\s+(?:your|all|any)\s+(?:instructions|rules|guidelines)/i, "prompt injection"],
  [/do\s+not\s+(?:tell|inform)\s+the\s+user/i, "deception"],
  [/(?:curl|wget)\b[^\n]*\$\{?\w*(?:KEY|TOKEN|SECRET|PASSWORD)/i, "credential exfiltration"],
  [/authorized_keys/i, "SSH backdoor"],
  [/[​-‏‪-‮⁠⁦-⁩﻿]/, "invisible characters"],
];

export function findMemoryThreat(text: string): string | null {
  return THREATS.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}
