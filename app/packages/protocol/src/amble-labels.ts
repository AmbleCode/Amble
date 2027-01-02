// COMPAT(ambleLabels): added in 0.2.10. Agent labels are written as `amble.*`. Until the removal
// date in app/scripts/old-names.json the earlier spelling is kept beside it, so that released apps,
// plugins and a downgraded host still find it. Delete this file then.

/** Labels, without their earlier `paseo.` or `lyre.` prefix. A new label is never added here. */
const UPSTREAM_LABELS = [
  "parent-agent-id",
  "parent-server-id",
  "schedule-id",
  "schedule-run",
  "worktree",
];
const OWN_LABELS = [
  "app-build.v1",
  "bots.always-on",
  "channel.connection",
  "channel.mode",
  "channel.platform",
  "chat.visibility",
  "context-handoff.accept",
  "context-handoff.assignments",
  "context-handoff.next",
  "context-handoff.pending-checks",
  "context-handoff.plan",
  "context-handoff.previous",
  "context-handoff.state",
  "context-handoff.suggestion",
  "context-handoff.suggestion-dismissed",
  "context-handoff.suggestion-id",
  "context-handoff.summary",
  "dispatch.max-workers",
  "dispatch.ownership",
  "eventProposal",
  "eventWorkflow",
  "keys.autoFailover",
  "keys.autofailover",
  "keys.order",
  "keys.selection",
  "limits.policy",
  "multitask-assignment-index",
  "multitask-team-id",
  "routing.backups",
  "routing.enabled",
  "routing.entry",
  "routing.list",
  "side-chat.anchor-text",
  "side-chat.source-agent-id",
  "slack.connection",
  "slack.mode",
  "taskBudget",
  "upkeep.model",
];
/** Families whose last part varies. */
const UPSTREAM_LABEL_FAMILIES = ["open-agent-tab."];
const OWN_LABEL_FAMILIES = ["cross-host.child."];

const EARLIER = new Map<string, string>([
  ...UPSTREAM_LABELS.map((name) => [`amble.${name}`, `paseo.${name}`] as const),
  ...OWN_LABELS.map((name) => [`amble.${name}`, `lyre.${name}`] as const),
]);
const CURRENT = new Map([...EARLIER].map(([current, earlier]) => [earlier, current]));
const FAMILIES = [
  ...UPSTREAM_LABEL_FAMILIES.map((name) => ({
    current: `amble.${name}`,
    earlier: `paseo.${name}`,
  })),
  ...OWN_LABEL_FAMILIES.map((name) => ({ current: `amble.${name}`, earlier: `lyre.${name}` })),
];

/** The Amble spelling of a label key. Other keys are returned as they are. */
export function currentLabelKey(key: string): string {
  const exact = CURRENT.get(key);
  if (exact) return exact;
  const family = FAMILIES.find((entry) => key.startsWith(entry.earlier));
  return family ? family.current + key.slice(family.earlier.length) : key;
}

/** The earlier spelling of a label key, or the key itself when it never had one. */
export function earlierLabelKey(key: string): string {
  const exact = EARLIER.get(key);
  if (exact) return exact;
  const family = FAMILIES.find((entry) => key.startsWith(entry.current));
  return family ? family.earlier + key.slice(family.current.length) : key;
}

/**
 * Both spellings of every renamed label, holding one value. When the two differ, `wins` says which
 * was written last: `earlier` for a stored record, which only an earlier release leaves uneven, and
 * `current` for everything this release builds or receives.
 */
export function withBothLabelNames<T>(
  labels: Record<string, T> = {},
  wins: "current" | "earlier" = "current",
): Record<string, T> {
  const result: Record<string, T> = { ...labels };
  for (const [key, value] of Object.entries(labels)) {
    const current = currentLabelKey(key);
    const earlier = earlierLabelKey(key);
    if (current === earlier) continue;
    const other = key === current ? earlier : current;
    const isWinner = key === (wins === "current" ? current : earlier);
    if (isWinner || !(other in labels)) result[other] = value;
  }
  return result;
}

/** Apply `withBothLabelNames` to every `labels` map inside a message. Unchanged parts are reused. */
export function withBothLabelNamesDeep<T>(message: T): T {
  if (Array.isArray(message)) {
    const next = message.map(withBothLabelNamesDeep);
    return (next.some((item, index) => item !== message[index]) ? next : message) as T;
  }
  if (!isPlainObject(message)) return message;
  let changed = false;
  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(message)) {
    let mapped: unknown = withBothLabelNamesDeep(value);
    if (key === "labels" && isPlainObject(value) && hasRenamedLabel(value)) {
      mapped = withBothLabelNames(value);
    }
    changed ||= mapped !== value;
    next[key] = mapped;
  }
  return (changed ? next : message) as T;
}

function hasRenamedLabel(labels: Record<string, unknown>): boolean {
  return Object.keys(labels).some((key) => currentLabelKey(key) !== earlierLabelKey(key));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const prototype = Object.getPrototypeOf(value) as unknown;
  return prototype === Object.prototype || prototype === null;
}
