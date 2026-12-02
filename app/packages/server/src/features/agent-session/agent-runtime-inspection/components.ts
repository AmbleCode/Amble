export interface RuntimeSourceLabel {
  scope: "project" | "external";
  label: string;
}

export interface RuntimeComponents {
  skills?: {
    observedAt: string;
    entries: Array<{ name: string; enabled: boolean | null; source?: RuntimeSourceLabel }>;
  };
  skillInvocations: Array<{ name: string; observedAt: string }>;
  hookEvents: Array<{
    event: string;
    outcome: "started" | "succeeded" | "failed" | "cancelled";
    observedAt: string;
    source?: RuntimeSourceLabel;
    diagnostic?: "HOOK_FAILED" | "HOOK_BLOCKED" | "HOOK_STOPPED";
  }>;
  hooks?: {
    status: "reported" | "unsupported" | "unknown";
    observedAt: string;
    entries: Array<{ event: string; enabled: boolean | null; source?: RuntimeSourceLabel }>;
  };
  configuredHookEvents?: string[];
  settingSources?: string[];
  reportedTools?: string[];
}

function hookOutcome(
  message: Record<string, unknown>,
): RuntimeComponents["hookEvents"][number]["outcome"] | undefined {
  if (message.subtype === "hook_started") return "started";
  if (message.subtype !== "hook_response") return undefined;
  switch (message.outcome) {
    case "success":
      return "succeeded";
    case "error":
      return "failed";
    case "cancelled":
      return "cancelled";
    default:
      return undefined;
  }
}

const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
export const safeComponentName = (value: unknown): value is string =>
  typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,99}$/.test(value);

function names(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length > 100 || !value.every(safeComponentName))
    return undefined;
  return [...new Set(value)];
}
function codexHookMetadata(value: unknown, sourceLabel: (path: string) => RuntimeSourceLabel) {
  const hook = record(value);
  if (
    !hook ||
    !safeComponentName(hook.eventName) ||
    typeof hook.enabled !== "boolean" ||
    typeof hook.sourcePath !== "string" ||
    hook.sourcePath.length > 4096
  )
    return;
  return { event: hook.eventName, enabled: hook.enabled, source: sourceLabel(hook.sourcePath) };
}
const hookDiagnostics: Partial<
  Record<string, NonNullable<RuntimeComponents["hookEvents"][number]["diagnostic"]>>
> = { failed: "HOOK_FAILED", blocked: "HOOK_BLOCKED", stopped: "HOOK_STOPPED" };

/** Metadata from existing native operations only; never inspect configuration files or hook output. */
export function openRuntimeComponents(
  now: () => string,
  sourceLabel: (path: string) => RuntimeSourceLabel,
) {
  let value: RuntimeComponents = { skillInvocations: [], hookEvents: [] };
  const seen = new Set<string>();
  const remember = (key: string): boolean => {
    if (seen.has(key)) return false;
    seen.add(key);
    if (seen.size > 200) seen.delete(seen.values().next().value!);
    return true;
  };
  return {
    observeCodexHooks(
      response: unknown,
      cwd: string,
      status: "reported" | "unsupported" | "unknown" = "reported",
    ) {
      const observedAt = now();
      value.hooks = { status, observedAt, entries: [] };
      if (status !== "reported") return;
      const data = record(response)?.data;
      if (!Array.isArray(data) || data.length > 100) {
        value.hooks.status = "unknown";
        return;
      }
      const selected = data.filter((entry) => record(entry)?.cwd === cwd);
      if (selected.length !== 1) {
        value.hooks.status = "unknown";
        return;
      }
      const entry = record(selected[0]);
      for (const field of ["warnings", "errors"] as const) {
        if (entry?.[field] !== undefined && (!Array.isArray(entry[field]) || entry[field].length)) {
          value.hooks.status = "unknown";
          return;
        }
      }
      const hooks = entry?.hooks;
      if (!Array.isArray(hooks) || hooks.length > 100) {
        value.hooks.status = "unknown";
        return;
      }
      const entries: NonNullable<RuntimeComponents["hooks"]>["entries"] = [];
      for (const raw of hooks) {
        const hook = codexHookMetadata(raw, sourceLabel);
        if (!hook) {
          value.hooks.status = "unknown";
          return;
        }
        entries.push(hook);
      }
      value.hooks.entries = entries;
    },
    observeCodexHook(message: Record<string, unknown>) {
      const run = record(message.run);
      if (
        !run ||
        !safeComponentName(run.eventName) ||
        typeof run.id !== "string" ||
        run.id.length > 200 ||
        typeof run.sourcePath !== "string" ||
        run.sourcePath.length > 4096
      )
        return false;
      const outcomes = {
        running: "started",
        completed: "succeeded",
        failed: "failed",
        blocked: "failed",
        stopped: "cancelled",
      } as const;
      if (typeof run.status !== "string" || !Object.hasOwn(outcomes, run.status)) return false;
      const outcome = outcomes[run.status as keyof typeof outcomes];
      if (!remember(`codex-hook:${run.id}:${outcome}`)) return false;
      const diagnostic = hookDiagnostics[run.status];
      value.hookEvents = [
        ...value.hookEvents.filter((entry) => entry.event !== run.eventName),
        {
          event: run.eventName,
          outcome,
          observedAt: now(),
          source: sourceLabel(run.sourcePath),
          ...(diagnostic ? { diagnostic } : {}),
        },
      ].slice(-50);
      return true;
    },
    observeCodexSkills(entries: unknown, observedAt = now()) {
      if (!Array.isArray(entries) || entries.length > 100) {
        delete value.skills;
        return;
      }
      const skills: NonNullable<RuntimeComponents["skills"]>["entries"] = [];
      const identities = new Set<string>();
      for (const item of entries) {
        const skill = record(item);
        if (
          !skill ||
          !safeComponentName(skill.name) ||
          typeof skill.path !== "string" ||
          skill.path.length > 4096 ||
          (skill.enabled !== undefined && typeof skill.enabled !== "boolean")
        ) {
          delete value.skills;
          return;
        }
        const entry = {
          name: skill.name,
          enabled: typeof skill.enabled === "boolean" ? skill.enabled : null,
          source: sourceLabel(skill.path),
        };
        const identity = JSON.stringify([
          entry.name,
          entry.enabled,
          entry.source.scope,
          entry.source.label,
        ]);
        if (identities.has(identity)) continue;
        identities.add(identity);
        skills.push(entry);
      }
      value.skills = { entries: skills, observedAt };
    },
    observeClaudeInit(message: Record<string, unknown>) {
      const skills = names(message.skills);
      if (skills)
        value.skills = {
          entries: skills.map((name) => ({ name, enabled: null })),
          observedAt: now(),
        };
      else delete value.skills;
      value.reportedTools = names(message.tools);
    },
    observeClaudeLaunch(settingSources: unknown, hookEvents: unknown) {
      value.settingSources = names(settingSources);
      value.configuredHookEvents = names(hookEvents);
    },
    observeHook(message: Record<string, unknown>) {
      if (
        !safeComponentName(message.hook_event) ||
        typeof message.hook_id !== "string" ||
        message.hook_id.length > 200
      )
        return false;
      const outcome = hookOutcome(message);
      if (!outcome || !remember(`hook:${message.hook_id}:${outcome}`)) return false;
      value.hookEvents = [
        ...value.hookEvents.filter((entry) => entry.event !== message.hook_event),
        { event: message.hook_event, outcome, observedAt: now() },
      ].slice(-50);
      return true;
    },
    observeSkillInvocation(name: unknown, id: unknown) {
      if (
        !safeComponentName(name) ||
        typeof id !== "string" ||
        id.length > 200 ||
        !remember(`skill:${id}`)
      )
        return false;
      value.skillInvocations = [
        ...value.skillInvocations.filter((entry) => entry.name !== name),
        { name, observedAt: now() },
      ].slice(-50);
      return true;
    },
    snapshot: () => structuredClone(value),
    clear() {
      value = { skillInvocations: [], hookEvents: [] };
      seen.clear();
    },
  };
}
