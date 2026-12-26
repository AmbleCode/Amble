/**
 * What a chat's check-ins have learned is worth raising. The points are kept inside each
 * check-in's own saved prompt, so the host stores them and the Bot reads them on every look.
 * Adapted from CopilotKit/OpenBot's proactivity learned notes (MIT).
 */
import { looksLikeSecret, NEEDS_YOU_LABEL } from "./model";

export const LEARNED_HEADER = "What you have learned about what is worth raising:";
export const LEARNED_MAX_POINTS = 20;
export const LEARNED_POINT_MAX = 200;
/** The closing instruction of every check-in prompt; the block sits just before it. */
const CLOSING = `End with one last line that starts with "${NEEDS_YOU_LABEL}"`;

/** One point per line: trimmed, bulletless, bounded, never a credential, the newest kept. */
export function cleanLearned(points: readonly string[]): string[] {
  const kept: string[] = [];
  for (const point of points) {
    const line = point
      .replace(/\s+/g, " ")
      .replace(/^\s*[-*•]\s*/, "")
      .trim();
    if (!line || looksLikeSecret(line)) continue;
    const bounded = line.slice(0, LEARNED_POINT_MAX);
    const earlier = kept.indexOf(bounded);
    if (earlier >= 0) kept.splice(earlier, 1);
    kept.push(bounded);
  }
  return kept.slice(-LEARNED_MAX_POINTS);
}

export function readLearned(prompt: string): string[] {
  const lines = prompt.split("\n");
  const start = lines.indexOf(LEARNED_HEADER);
  if (start < 0) return [];
  const points: string[] = [];
  for (let index = start + 1; index < lines.length; index += 1) {
    if (!lines[index]!.startsWith("- ")) break;
    points.push(lines[index]!.slice(2));
  }
  return points;
}

export function writeLearned(prompt: string, points: readonly string[]): string {
  const lines = prompt.split("\n");
  const start = lines.indexOf(LEARNED_HEADER);
  if (start >= 0) {
    let end = start + 1;
    while (end < lines.length && lines[end]!.startsWith("- ")) end += 1;
    lines.splice(start, end - start);
  }
  const cleaned = cleanLearned(points);
  if (cleaned.length > 0) {
    const closing = lines.findIndex((line) => line.startsWith(CLOSING));
    const block = [LEARNED_HEADER, ...cleaned.map((point) => `- ${point}`)];
    lines.splice(closing < 0 ? lines.length : closing, 0, ...block);
  }
  return lines.join("\n");
}

export function feedbackPoint(useful: boolean, subject: string, item: string): string {
  return `${useful ? "Worth raising" : "Not worth raising"} (${subject}): ${item}`;
}

/** Adds one point, replacing an earlier verdict on the same item. */
export function withFeedback(
  points: readonly string[],
  useful: boolean,
  subject: string,
  item: string,
): string[] {
  const opposite = cleanLearned([feedbackPoint(!useful, subject, item)])[0];
  return cleanLearned([
    ...points.filter((point) => point !== opposite),
    feedbackPoint(useful, subject, item),
  ]);
}
