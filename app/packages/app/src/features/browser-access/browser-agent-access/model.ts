export type BrowserAccessGrantKind = "agent" | "workspace";
export interface BrowserAccessGrant {
  kind: BrowserAccessGrantKind;
  id: string;
}
export interface BrowserAccessPolicy {
  mode: "all" | "listed";
  grants: BrowserAccessGrant[];
}

const PREFIXES: Record<string, BrowserAccessGrantKind> = {
  agent: "agent",
  workspace: "workspace",
};

/**
 * Reads one grant per line, as `agent:<id>` or `workspace:<id>`. Blank lines are skipped. Anything
 * else is returned in `invalid`, so the owner is told instead of a line being quietly dropped.
 */
export function parseGrants(text: string): { grants: BrowserAccessGrant[]; invalid: string[] } {
  const grants: BrowserAccessGrant[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    const kind = colon > 0 ? PREFIXES[line.slice(0, colon).trim().toLowerCase()] : undefined;
    const id = colon > 0 ? line.slice(colon + 1).trim() : "";
    if (!kind || !id || id.length > 256) {
      invalid.push(line);
      continue;
    }
    const key = `${kind}:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    grants.push({ kind, id });
  }
  return { grants, invalid };
}

export function formatGrants(grants: readonly BrowserAccessGrant[]): string {
  return grants.map((grant) => `${grant.kind}:${grant.id}`).join("\n");
}
