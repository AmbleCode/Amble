import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  expandLegacyAmbleToolRules,
  legacyAmbleToolAlias,
} from "../../../../features/mcp/mcp-servers/index.js";
import type { ClaudeOptions } from "./query.js";

// COMPAT(amble-mcp-prefix): `paseo` and `lyre` alias to `amble`; retain through 2027-04-26,
// then retire only with explicit migration, release notice and peer acceptance.

type Settings = NonNullable<Exclude<ClaudeOptions["settings"], string>>;
type RecordValue = Record<string, unknown>;

function record(value: unknown): RecordValue {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as RecordValue) : {};
}

function rules(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((rule): rule is string => typeof rule === "string")
    : [];
}

const TOOL_HOOK_EVENTS = new Set([
  "PreToolUse",
  "PostToolUse",
  "PostToolUseFailure",
  "PermissionRequest",
  "PermissionDenied",
]);

function hookMatcherRegex(matcher: string): string {
  // Native Claude treats simple lists as exact names rather than regexes.
  return /^[a-zA-Z0-9_\-,| ]+$/.test(matcher)
    ? `^(?:${matcher
        .split(/[|,]/)
        .map((name) => name.trim())
        .join("|")})$`
    : matcher;
}

function hookAliasMatcher(original: string): string {
  try {
    // The disjoint matcher contains both expressions. Named captures would be
    // duplicated, and numeric backreferences would address different groups.
    // Require explicit migration instead of silently changing executable policy.
    if (/\\[1-9]|\(\?<[^=!]/.test(original)) throw new Error();
    const alias = original.replace(/mcp__(?:paseo|lyre)__/g, "mcp__amble__");
    const matcher = `^(?!(?:.*(?:${original}).*)$)(?:.*(?:${alias}).*)$`;
    new RegExp(matcher);
    return matcher;
  } catch {
    throw new Error("INVALID_CONFIG: Review the legacy Amble tool hook matcher before launching.");
  }
}

/** Copy just compatibility additions, never settings env, credentials or commands rewritten as text. */
export function legacyClaudeSettingsAliases(settings: unknown): Settings {
  const source = record(settings);
  const permissions = record(source.permissions);
  const aliases: RecordValue = {};
  for (const key of ["allow", "ask", "deny"]) {
    const additions = rules(permissions[key]).flatMap((rule) => {
      const alias = legacyAmbleToolAlias(rule);
      return alias === rule ? [] : [alias];
    });
    if (additions.length) aliases[key] = [...new Set(additions)];
  }
  const hooks: RecordValue = {};
  for (const [event, matchers] of Object.entries(record(source.hooks))) {
    if (!TOOL_HOOK_EVENTS.has(event) || !Array.isArray(matchers)) continue;
    const additions = matchers.flatMap((value) => {
      const entry = record(value);
      if (typeof entry.matcher !== "string" || !/mcp__(?:paseo|lyre)__/.test(entry.matcher))
        return [];
      const original = hookMatcherRegex(entry.matcher);
      // Native settings still run the original matcher. Exclude its matches so
      // an alternation already matching both names never executes a hook twice.
      return [{ ...entry, matcher: hookAliasMatcher(original) }];
    });
    if (additions.length) hooks[event] = additions;
  }
  return {
    ...(Object.keys(aliases).length ? { permissions: aliases } : {}),
    ...(Object.keys(hooks).length ? { hooks } : {}),
  } as Settings;
}

/** The CLI keeps loading its normal sources; only legacy-name additions use the flag layer. */
export async function applyClaudeMcpToolAliases(
  options: ClaudeOptions,
  configDir: string,
): Promise<ClaudeOptions> {
  if (options.settings && typeof options.settings === "string")
    throw new Error(
      "INVALID_CONFIG: Review legacy Amble tool rules in the selected settings file.",
    );
  // Only an empty string reaches here; it carries no settings, like undefined.
  const settings: Settings = typeof options.settings === "string" ? {} : (options.settings ?? {});
  const sources: Settings[] = [];
  const files = [
    path.join(configDir, "settings.json"),
    path.join(options.cwd!, ".claude", "settings.json"),
    path.join(options.cwd!, ".claude", "settings.local.json"),
  ];
  for (const file of new Set(files)) {
    try {
      const contents = (await readFile(file, "utf8")).replace(/^\uFEFF/, "");
      sources.push(legacyClaudeSettingsAliases(JSON.parse(contents)));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT")
        throw new Error(
          "INVALID_CONFIG: Claude settings could not be checked for legacy Amble tool rules.",
          { cause: error },
        );
    }
  }
  sources.push(legacyClaudeSettingsAliases(settings));
  const permissions = { ...record(settings.permissions) };
  const hooks = { ...record(settings.hooks) };
  for (const source of sources) {
    for (const [key, additions] of Object.entries(record(source.permissions)))
      permissions[key] = [...new Set([...rules(permissions[key]), ...rules(additions)])];
    for (const [event, additions] of Object.entries(record(source.hooks)))
      hooks[event] = [
        ...(Array.isArray(hooks[event]) ? hooks[event] : []),
        ...(additions as unknown[]),
      ];
  }
  return {
    ...options,
    ...(options.allowedTools
      ? { allowedTools: expandLegacyAmbleToolRules(options.allowedTools) }
      : {}),
    ...(options.disallowedTools
      ? { disallowedTools: expandLegacyAmbleToolRules(options.disallowedTools) }
      : {}),
    ...(Object.keys(permissions).length || Object.keys(hooks).length
      ? {
          settings: {
            ...settings,
            ...(Object.keys(permissions).length ? { permissions } : {}),
            ...(Object.keys(hooks).length ? { hooks } : {}),
          } as Settings,
        }
      : {}),
  };
}
