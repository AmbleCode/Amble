import { saveFileToDevice } from "@/features/file-previews/device-file-save";
import type { Dot } from "../model";

/** A bot package is a small hand-readable note, never a backup of grants or bindings. */
export const BOT_EXPORT_MAX_BYTES = 40_000;

const SECRET_PATTERNS = [
  /\bsk-[A-Za-z0-9_-]{16,}/g,
  /\b(?:ghp|gho|ghu|ghs|github_pat)_[A-Za-z0-9_]{16,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi,
];

/** Best-effort only: instructions are the user's text, so the export says what it leaves out. */
export function redactSecrets(text: string): string {
  return SECRET_PATTERNS.reduce((value, pattern) => value.replace(pattern, "[redacted]"), text);
}

export function botExportFileName(dot: Pick<Dot, "name">): string {
  const base = dot.name
    .replace(/[^\p{L}\p{N} -]/gu, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60);
  return `${base || "bot"}.bot.md`;
}

/**
 * Name and instructions only. Spaces, computer grants, model and profile bindings, chats and
 * drafts stay on this device; importing a package never grants anything.
 */
export function botExportMarkdown(dot: Pick<Dot, "name" | "instructions">): string {
  const name = dot.name.trim() || "Unnamed bot";
  const instructions = redactSecrets(dot.instructions.trim());
  const body = [
    `# ${name.replace(/\s+/g, " ")}`,
    "",
    "## Instructions",
    "",
    instructions || "_No instructions._",
    "",
    "---",
    "Exported from Amble Bots. Contains the name and instructions only: no Spaces, computer",
    "access, models, chats or credentials. Review the text before sharing it.",
    "",
  ].join("\n");
  const bytes = new TextEncoder().encode(body);
  if (bytes.length <= BOT_EXPORT_MAX_BYTES) return body;
  // Cut on a character boundary and say so; a silent truncation would read as the whole bot.
  const cut = new TextDecoder()
    .decode(bytes.slice(0, BOT_EXPORT_MAX_BYTES - 200))
    .replace(/\uFFFD+$/u, "");
  return `${cut}\n\n_Truncated: instructions exceeded the export size limit._\n`;
}

export async function exportBotPackage(dot: Dot): Promise<void> {
  await saveFileToDevice(new TextEncoder().encode(botExportMarkdown(dot)), botExportFileName(dot), {
    isActive: () => true,
    maximumBytes: BOT_EXPORT_MAX_BYTES,
    fallbackName: "bot.bot.md",
    mimeType: "text/markdown",
  });
}
