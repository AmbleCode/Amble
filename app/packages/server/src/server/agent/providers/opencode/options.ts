// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ProviderOptions, ToolPolicy } from "@getpaseo/protocol/agent-types";
import { z } from "zod";
import { MANAGER_TOOL_NAMES } from "../../../../features/manager-suite/manager/index.js";

import { preapprovedMcpTools } from "../../tool-policy.js";

const PermissionActionSchema = z.enum(["ask", "allow", "deny"]);
const PermissionRuleSchema = z.union([
  PermissionActionSchema,
  z.record(z.string(), PermissionActionSchema),
]);

// OpenCode Config.permission, maintained against @opencode-ai/sdk 1.14.46.
export const OpenCodeProviderOptionsSchema = z
  .object({
    // Composer control: approves permission prompts without asking.
    auto_accept: z.boolean().optional(),
    permission: z
      .union([
        PermissionActionSchema,
        z
          .object({
            read: PermissionRuleSchema.optional(),
            edit: PermissionRuleSchema.optional(),
            glob: PermissionRuleSchema.optional(),
            grep: PermissionRuleSchema.optional(),
            list: PermissionRuleSchema.optional(),
            bash: PermissionRuleSchema.optional(),
            task: PermissionRuleSchema.optional(),
            external_directory: PermissionRuleSchema.optional(),
            todowrite: PermissionActionSchema.optional(),
            question: PermissionActionSchema.optional(),
            webfetch: PermissionActionSchema.optional(),
            websearch: PermissionActionSchema.optional(),
            codesearch: PermissionActionSchema.optional(),
            repo_clone: PermissionRuleSchema.optional(),
            repo_overview: PermissionRuleSchema.optional(),
            lsp: PermissionRuleSchema.optional(),
            doom_loop: PermissionActionSchema.optional(),
            skill: PermissionRuleSchema.optional(),
          })
          .strict(),
      ])
      .optional(),
  })
  .strict() satisfies z.ZodType<ProviderOptions>;

export type OpenCodeProviderOptions = z.infer<typeof OpenCodeProviderOptionsSchema>;

/**
 * Response-serialization tool that OpenCode injects for a `json_schema` response
 * format. At v1.18.32 (`packages/opencode/src/session/prompt.ts`) its execute
 * captures the model's final JSON and returns a fixed string: it reads no file,
 * spawns no process and makes no network call. The permission filter selects the
 * last matching rule, so a wildcard deny placed before this rule still governs
 * every other tool.
 */
export const STRUCTURED_OUTPUT_PERMISSION = "StructuredOutput";

/**
 * Permission rules for a borrowed remote-model source session. Isolation is fixed
 * here rather than derived from caller options: everything is denied, and only
 * response serialization is re-allowed, so a broad caller grant or provider option
 * cannot widen a source session. Shared by session creation and every permission
 * reapplication or resume so the two cannot drift.
 */
export function buildRemoteInferencePermissionRules(): OpenCodePermissionRule[] {
  return [
    { permission: "*", pattern: "*", action: "deny" },
    { permission: STRUCTURED_OUTPUT_PERMISSION, pattern: "*", action: "allow" },
  ];
}

export function buildManagerPermissionRules(): OpenCodePermissionRule[] {
  return [
    { permission: "*", pattern: "*", action: "deny" },
    // The two entries the Manager's tools are loaded through; each call still asks by tool name.
    ...["tools", "call", ...MANAGER_TOOL_NAMES].map((tool) => ({
      permission: `amble_${tool}`,
      pattern: "*",
      action: "allow" as const,
    })),
  ];
}

export interface OpenCodePermissionRule {
  permission: string;
  pattern: string;
  action: "ask" | "allow" | "deny";
}

/** The session ruleset. OpenCode takes the last matching rule, so what Amble adds goes last. */
function buildOpenCodePermissionRulesUnaliased(
  options: OpenCodeProviderOptions | undefined,
  toolPolicy: ToolPolicy | undefined,
): OpenCodePermissionRule[] | undefined {
  const rules = [
    ...authoredPermissionRules(options?.permission),
    ...preapprovedMcpTools(toolPolicy).map((grant) => ({
      permission: `${grant.server}_${grant.tool}`,
      pattern: "*",
      action: "allow" as const,
    })),
  ];
  // Rejecting an open question ends the OpenCode turn, so when nobody can answer, it cannot ask.
  if (toolPolicy?.unmatched === "deny") {
    rules.push({ permission: "question", pattern: "*", action: "deny" });
  }
  return rules.length > 0 ? rules : undefined;
}

function authoredPermissionRules(
  permission: OpenCodeProviderOptions["permission"],
): OpenCodePermissionRule[] {
  if (typeof permission === "string") {
    return [{ permission: "*", pattern: "*", action: permission }];
  }
  if (!permission || typeof permission !== "object" || Array.isArray(permission)) return [];
  return Object.entries(permission).flatMap(([name, rule]) => {
    if (typeof rule === "string") {
      return [{ permission: name, pattern: "*", action: rule }];
    }
    if (!rule || typeof rule !== "object" || Array.isArray(rule)) return [];
    return Object.entries(rule).flatMap(([pattern, action]) =>
      typeof action === "string" ? [{ permission: name, pattern, action }] : [],
    );
  });
}

// COMPAT(amble-tool-prefix): remove after 2027-04-26. Saved rules and grants written for
// the former `paseo_` (upstream) and `lyre_` (v0.2.0-v0.2.4) tool names also govern the
// `amble_` names.
export function buildOpenCodePermissionRules(
  options: OpenCodeProviderOptions | undefined,
  toolPolicy: ToolPolicy | undefined,
): OpenCodePermissionRule[] | undefined {
  const rules = buildOpenCodePermissionRulesUnaliased(options, toolPolicy);
  if (!rules) return rules;
  const aliases = rules
    .filter((rule) => /^(?:paseo|lyre)_/.test(rule.permission))
    .map((rule) =>
      Object.assign({}, rule, {
        permission: rule.permission.replace(/^(?:paseo|lyre)_/, "amble_"),
      }),
    );
  return withToolLoading(aliases.length ? [...rules, ...aliases] : rules);
}

/**
 * Rules that deny everything but named Amble tools must also allow the two entries those tools
 * are loaded through. A rule the author wrote for either entry is kept as it is.
 */
function withToolLoading(rules: OpenCodePermissionRule[]): OpenCodePermissionRule[] {
  const denyAll = rules.some((rule) => rule.permission === "*" && rule.action === "deny");
  const allowsAmble = rules.some(
    (rule) => rule.permission.startsWith("amble_") && rule.action !== "deny",
  );
  if (!denyAll || !allowsAmble) return rules;
  const loading = ["amble_tools", "amble_call"]
    .filter((permission) => !rules.some((rule) => rule.permission === permission))
    .map((permission) => ({ permission, pattern: "*", action: "allow" as const }));
  return [...rules, ...loading];
}
