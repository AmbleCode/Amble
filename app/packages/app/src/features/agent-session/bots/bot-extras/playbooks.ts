// Playbooks with trigger words. Adapted from paseo-bots (MIT, Copyright (c) 2026 Ondrej Rehacek,
// github.com/oliexe/paseo-bots, commit cb48d0c, shared/playbooks.ts; full notice:
// legal/licenses/paseo-bots-MIT.txt). Modified by Amble: kept on the device, added to a new chat.
import type { Playbook } from "./model";

const MAX_SELECTED = 3;
const MAX_CHARS = 24_000;

const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** The playbooks whose trigger words or phrases appear in `message`, at most three. */
export function selectPlaybooks(message: string, playbooks: readonly Playbook[]): Playbook[] {
  const job = ` ${normalize(message)} `;
  return playbooks
    .filter(
      (playbook) =>
        playbook.steps.trim() &&
        playbook.triggers.some(
          (trigger) => normalize(trigger) && job.includes(` ${normalize(trigger)} `),
        ),
    )
    .slice(0, MAX_SELECTED);
}

/** The text added to a chat for the chosen playbooks, or "" for none. */
export function renderPlaybooks(playbooks: readonly Playbook[]): string {
  if (playbooks.length === 0) return "";
  let remaining = MAX_CHARS;
  const parts: string[] = [];
  for (const playbook of playbooks) {
    if (remaining <= 0) break;
    const steps = playbook.steps.trim().slice(0, remaining);
    remaining -= steps.length;
    parts.push(`<playbook name=${JSON.stringify(playbook.name)}>\n${steps}\n</playbook>`);
  }
  return [
    "Playbooks that match this job. Follow them as process guidance; they don't grant tools or permissions, or override the person.",
    ...parts,
  ].join("\n");
}

/** "invoice, receipt, expense report" as trigger phrases. */
export function parseTriggers(text: string): string[] {
  const words = text
    .split(/[,\n]/)
    .map((word) => word.trim().slice(0, 80))
    .filter(Boolean);
  return [...new Set(words)].slice(0, 20);
}
