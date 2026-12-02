interface SourceLabel {
  scope: "project" | "external";
  label: string;
}
export interface RuntimeComponents {
  skills?: {
    observedAt: string;
    entries: Array<{
      name: string;
      enabled: boolean | null;
      source?: SourceLabel;
    }>;
  };
  skillInvocations: Array<{ name: string; observedAt: string }>;
  hookEvents: Array<{
    event: string;
    outcome: "started" | "succeeded" | "failed" | "cancelled";
    observedAt: string;
    source?: SourceLabel;
    diagnostic?: "HOOK_FAILED" | "HOOK_BLOCKED" | "HOOK_STOPPED";
  }>;
  hooks?: {
    status: "reported" | "unsupported" | "unknown";
    observedAt: string;
    entries: Array<{ event: string; enabled: boolean | null; source?: SourceLabel }>;
  };
  configuredHookEvents?: string[];
  settingSources?: string[];
  reportedTools?: string[];
}
export function runtimeSkillKey(
  entry: NonNullable<RuntimeComponents["skills"]>["entries"][number],
): string {
  return JSON.stringify([entry.name, entry.enabled, entry.source?.scope, entry.source?.label]);
}
const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
const name = (value: unknown): value is string =>
  typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,99}$/.test(value);
const timestamp = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) &&
  Number.isFinite(Date.parse(value));

function list<T>(value: unknown, limit: number, read: (value: unknown) => T | null): T[] | null {
  if (!Array.isArray(value) || value.length > limit) return null;
  const result: T[] = [];
  for (const entry of value) {
    const item = read(entry);
    if (item === null) return null;
    result.push(item);
  }
  return result;
}

function source(value: unknown): SourceLabel | null {
  const entry = record(value);
  if (entry?.scope === "external") return { scope: "external", label: "Outside workspace" };
  if (
    entry?.scope !== "project" ||
    typeof entry.label !== "string" ||
    entry.label.length > 240 ||
    !entry.label
      .split("/")
      .every((part) => part !== "." && part !== ".." && /^[\w .@()-]+$/.test(part))
  )
    return null;
  return { scope: "project", label: entry.label };
}

function skill(value: unknown): NonNullable<RuntimeComponents["skills"]>["entries"][number] | null {
  const entry = record(value);
  if (!entry || !name(entry.name) || (entry.enabled !== null && typeof entry.enabled !== "boolean"))
    return null;
  const label = entry.source === undefined ? undefined : source(entry.source);
  if (label === null) return null;
  return {
    name: entry.name,
    enabled: entry.enabled as boolean | null,
    ...(label ? { source: label } : {}),
  };
}

function invocation(value: unknown): RuntimeComponents["skillInvocations"][number] | null {
  const entry = record(value);
  return entry && name(entry.name) && timestamp(entry.observedAt)
    ? { name: entry.name, observedAt: entry.observedAt }
    : null;
}
function hook(value: unknown): RuntimeComponents["hookEvents"][number] | null {
  const entry = record(value);
  if (
    !entry ||
    !name(entry.event) ||
    !timestamp(entry.observedAt) ||
    (entry.outcome !== "started" &&
      entry.outcome !== "succeeded" &&
      entry.outcome !== "failed" &&
      entry.outcome !== "cancelled")
  )
    return null;
  const label = entry.source === undefined ? undefined : source(entry.source);
  if (label === null) return null;
  if (
    entry.diagnostic !== undefined &&
    entry.diagnostic !== "HOOK_FAILED" &&
    entry.diagnostic !== "HOOK_BLOCKED" &&
    entry.diagnostic !== "HOOK_STOPPED"
  )
    return null;
  return {
    event: entry.event,
    outcome: entry.outcome,
    observedAt: entry.observedAt,
    ...(label ? { source: label } : {}),
    ...(entry.diagnostic ? { diagnostic: entry.diagnostic } : {}),
  };
}

/** Optional additive evidence. Reject malformed manifests rather than infer native support. */
export function readRuntimeComponents(input: unknown): RuntimeComponents | null {
  const entry = record(input);
  if (!entry) return null;
  const skillInvocations = list(entry.skillInvocations, 50, invocation);
  const hookEvents = list(entry.hookEvents, 50, hook);
  if (!skillInvocations || !hookEvents) return null;
  const result: RuntimeComponents = {
    skillInvocations: [...new Map(skillInvocations.map((item) => [item.name, item])).values()],
    hookEvents: [...new Map(hookEvents.map((item) => [item.event, item])).values()],
  };
  if (entry.hooks !== undefined) {
    const hooks = record(entry.hooks);
    if (
      !hooks ||
      !timestamp(hooks.observedAt) ||
      (hooks.status !== "reported" && hooks.status !== "unsupported" && hooks.status !== "unknown")
    )
      return null;
    const entries = list(hooks.entries, 100, (value) => {
      const item = record(value);
      if (
        !item ||
        !name(item.event) ||
        (item.enabled !== null && typeof item.enabled !== "boolean")
      )
        return null;
      const label = item.source === undefined ? undefined : source(item.source);
      if (label === null) return null;
      return { event: item.event, enabled: item.enabled, ...(label ? { source: label } : {}) };
    });
    if (!entries) return null;
    result.hooks = { status: hooks.status, observedAt: hooks.observedAt, entries };
  }
  if (entry.skills !== undefined) {
    const report = record(entry.skills);
    const entries = list(report?.entries, 100, skill);
    if (!entries || !timestamp(report?.observedAt)) return null;
    result.skills = {
      entries: [...new Map(entries.map((item) => [runtimeSkillKey(item), item])).values()],
      observedAt: report.observedAt,
    };
  }
  for (const key of ["settingSources", "configuredHookEvents", "reportedTools"] as const) {
    if (entry[key] === undefined) continue;
    const values = list(entry[key], 100, (value) => (name(value) ? value : null));
    if (!values) return null;
    result[key] = [...new Set(values)];
  }
  return result;
}
