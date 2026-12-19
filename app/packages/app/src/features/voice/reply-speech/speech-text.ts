const MAX_SPOKEN_CHARS = 6000;
const LONG_SPOKEN_REPLY_CHARS = 420;
const SPOKEN_SUMMARY_MAX_CHARS = 260;

/** Plain text suitable for speech: code, links, images and markdown markers are not read out. */
export function replyToSpeechText(markdown: string): string {
  const text = markdown
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*([-*+]|\d+[.)])\s+/gm, "")
    .replace(/(\*\*|__|\*|_|~~)/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > MAX_SPOKEN_CHARS ? `${text.slice(0, MAX_SPOKEN_CHARS)}…` : text;
}

function clipSpokenSummary(text: string): string {
  if (text.length <= SPOKEN_SUMMARY_MAX_CHARS) return text.trim();
  const clipped = text.slice(0, SPOKEN_SUMMARY_MAX_CHARS);
  const wordBoundary = clipped.lastIndexOf(" ");
  return `${(wordBoundary > SPOKEN_SUMMARY_MAX_CHARS * 0.6 ? clipped.slice(0, wordBoundary) : clipped).trim()}…`;
}

/**
 * Auto-read text for a settled reply. Short replies stay whole; a long reply is spoken as a
 * brief opening summary and points to the full answer left in the chat. Manual playback keeps
 * using `replyToSpeechText` so the person can still choose to hear everything.
 */
export function replyToSpokenSummary(markdown: string): string {
  const full = replyToSpeechText(markdown);
  if (full.length <= LONG_SPOKEN_REPLY_CHARS) return full;
  const sentences = full.split(/(?<=[.!?])\s+/).filter((sentence) => sentence.trim());
  let summary = "";
  for (const sentence of sentences.slice(0, 3)) {
    const candidate = summary ? `${summary} ${sentence}` : sentence;
    if (summary && candidate.length > SPOKEN_SUMMARY_MAX_CHARS) break;
    summary = candidate;
    if (summary.length >= 140) break;
  }
  if (!summary) summary = full;
  return `${clipSpokenSummary(summary)} The full answer is in the chat.`;
}
