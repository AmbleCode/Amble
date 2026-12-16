/* Wording adapted from NousResearch/hermes-agent (MIT); see THIRD_PARTY_NOTICES.md. */
export interface Finding {
  path: string;
  rule: string;
  reminder: string;
}

const MAX_FILES_PER_RULE = 5;

export function formatWarning(findings: readonly Finding[]): string {
  const byRule = new Map<string, { reminder: string; paths: string[] }>();
  for (const finding of findings) {
    const entry = byRule.get(finding.rule) ?? { reminder: finding.reminder, paths: [] };
    entry.paths.push(finding.path);
    byRule.set(finding.rule, entry);
  }
  const lines = ["⚠️ Amble code safety check: code you just wrote matches a risky pattern.", ""];
  for (const [rule, { reminder, paths }] of byRule) {
    const shown = paths.slice(0, MAX_FILES_PER_RULE).join(", ");
    const more = paths.length - MAX_FILES_PER_RULE;
    lines.push(`${rule} in ${shown}${more > 0 ? ` and ${more} more` : ""}`, reminder, "");
  }
  lines.push(
    "This is an automatic check and can be a false positive. If the code is safe here, say why in a short comment and carry on with your task. Otherwise, fix it.",
  );
  return lines.join("\n");
}
