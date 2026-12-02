// Splits a reply into short pieces the way voice mode does before speaking
// (server/agent/tts-manager.ts `splitTextForTts`): sentences first, then clauses, then words, at
// most 260 characters each. Short pieces start playing sooner and keep each host request small.
export const MAX_SPEECH_SEGMENT_CHARS = 260;

function splitOversized(fragment: string, maxChars: number): string[] {
  const trimmed = fragment.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxChars) return [trimmed];

  const clauses = trimmed.split(/(?<=[,;:])\s+/);
  if (clauses.length > 1) {
    const parts: string[] = [];
    let current = "";
    for (const clause of clauses) {
      const text = clause.trim();
      if (!text) continue;
      if (text.length > maxChars) {
        if (current) parts.push(current);
        current = "";
        parts.push(...splitOversized(text, maxChars));
      } else if (!current) {
        current = text;
      } else if (current.length + 1 + text.length <= maxChars) {
        current = `${current} ${text}`;
      } else {
        parts.push(current);
        current = text;
      }
    }
    if (current) parts.push(current);
    if (parts.length > 1 || parts[0] !== trimmed) return parts;
  }

  const parts: string[] = [];
  let remaining = trimmed;
  while (remaining.length > maxChars) {
    let index = remaining.lastIndexOf(" ", maxChars);
    if (index < Math.floor(maxChars * 0.5)) index = maxChars;
    parts.push(remaining.slice(0, index).trim());
    remaining = remaining.slice(index).trim();
  }
  if (remaining) parts.push(remaining);
  return parts;
}

export function splitSpeechSegments(text: string, maxChars = MAX_SPEECH_SEGMENT_CHARS): string[] {
  const normalized = text.trim().replace(/\s+/g, " ");
  if (!normalized) return [];
  return normalized
    .split(/(?<=[.!?])\s+/)
    .flatMap((sentence) => splitOversized(sentence, maxChars));
}
