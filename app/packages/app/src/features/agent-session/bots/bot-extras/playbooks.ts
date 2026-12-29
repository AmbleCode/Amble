export { renderPlaybooks, selectPlaybooks } from "@getpaseo/protocol/bot-playbooks";

/** "invoice, receipt, expense report" as trigger phrases. */
export function parseTriggers(text: string): string[] {
  const words = text
    .split(/[,\n]/)
    .map((word) => word.trim().slice(0, 80))
    .filter(Boolean);
  return [...new Set(words)].slice(0, 20);
}
