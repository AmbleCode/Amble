// Adapted from Herdr v0.9.5 src/detect/manifest.rs (Apache-2.0, see ./herdr/NOTICE.md).
// Modified by Amble Contributors: TypeScript rule engine, TOML input and explain output.
import {
  manifestKeyForAgent,
  agentPathLabel,
  isAgentDefinitionId,
  parseAgentLabel,
  type DetectedAgentId,
} from "./agents.js";
import { BUNDLED_AGENT_MANIFESTS } from "./bundled-manifests.js";
import { parseToml, type TomlTable, type TomlValue } from "./manifest-parser.js";

export type AgentScreenState = "idle" | "working" | "blocked" | "unknown";
export type ManifestStateName = AgentScreenState;

export interface DetectionInput {
  screen: string;
  oscTitle: string;
  oscProgress: string;
}

export interface DetectionExplain {
  agent: string | null;
  state: AgentScreenState;
  manifestSource: "bundled" | null;
  matchedRule: MatchedRule | null;
  screenDetectionSkipped: boolean;
  visibleIdle: boolean;
  visibleBlocker: boolean;
  visibleWorking: boolean;
  skipStateUpdate: boolean;
  skippedUpdateReason: string | null;
  fallbackReason: string | null;
  evaluatedRules: EvaluatedRule[];
  warning: string | null;
  manifestVersion: string | null;
}

export interface MatchedRule {
  id: string;
  priority: number;
  region: string;
  state: AgentScreenState;
}

export interface EvaluatedRule {
  id: string;
  priority: number;
  region: string;
  evidence: RuleEvidence;
  state: AgentScreenState;
  matched: boolean;
}

export interface RuleEvidence {
  contains: string[];
  regex: string[];
  lineRegex: string[];
  allCount: number;
  anyCount: number;
  notCount: number;
  regionBytes: number;
  regionPreview: string;
}

export interface ManifestGate {
  all: ManifestGate[];
  any: ManifestGate[];
  not: ManifestGate[];
  contains: string[];
  regex: string[];
  lineRegex: string[];
}

export interface ManifestRule extends ManifestGate {
  id: string;
  state: AgentScreenState | null;
  priority: number;
  region: string;
  visibleIdle: boolean;
  visibleBlocker: boolean;
  visibleWorking: boolean;
  skipStateUpdate: boolean;
}

export interface AgentManifest {
  id: string;
  version: string | null;
  minEngineVersion: number;
  aliases: string[];
  rules: ManifestRule[];
}

export const DEFAULT_KNOWN_AGENT_IDLE_FALLBACK = "default_known_agent_idle_fallback";

interface CompiledGate {
  all: CompiledGate[];
  any: CompiledGate[];
  not: CompiledGate[];
  contains: string[];
  regex: RegExp[];
  lineRegex: RegExp[];
}

interface CompiledRule {
  rule: ManifestRule;
  gate: CompiledGate;
}

interface LoadedManifest {
  manifest: AgentManifest;
  rules: CompiledRule[];
}

const manifestCache = new Map<string, LoadedManifest | null>();

export function parseAgentManifestToml(raw: string): AgentManifest {
  const table = parseToml(raw);
  assertKnownKeys(
    table,
    ["id", "version", "min_engine_version", "updated_at", "aliases", "rules"],
    "manifest",
  );
  const id = requiredString(table, "id", "manifest");
  const version = optionalString(table, "version", "manifest") ?? null;
  const minEngineVersion = optionalNumber(table, "min_engine_version", "manifest") ?? 1;
  const aliases = optionalStringArray(table, "aliases", "manifest") ?? [];
  const rawRules = table.rules;
  if (!Array.isArray(rawRules)) throw new Error(`manifest ${id}: rules must be an array`);
  const rules = rawRules.map((entry, index) => parseRule(entry, `${id}.rules[${index}]`));
  if (rules.length === 0) throw new Error(`manifest ${id}: at least one rule is required`);
  return { id, version, minEngineVersion, aliases, rules };
}

function parseRule(value: TomlValue, context: string): ManifestRule {
  const table = expectTable(value, context);
  assertKnownKeys(
    table,
    [
      "id",
      "state",
      "priority",
      "region",
      "visible_idle",
      "visible_blocker",
      "visible_working",
      "skip_state_update",
      "all",
      "any",
      "not",
      "contains",
      "regex",
      "line_regex",
    ],
    context,
  );
  const stateValue = optionalString(table, "state", context);
  const state = stateValue === undefined ? null : parseState(stateValue, context);
  const gate = parseGate(table, context);
  return {
    ...gate,
    id: requiredString(table, "id", context),
    state,
    priority: optionalNumber(table, "priority", context) ?? 0,
    region: optionalString(table, "region", context) ?? "whole_recent",
    visibleIdle: optionalBoolean(table, "visible_idle", context) ?? false,
    visibleBlocker: optionalBoolean(table, "visible_blocker", context) ?? false,
    visibleWorking: optionalBoolean(table, "visible_working", context) ?? false,
    skipStateUpdate: optionalBoolean(table, "skip_state_update", context) ?? false,
  };
}

function parseGate(table: TomlTable, context: string): ManifestGate {
  return {
    all: parseGateArray(table, "all", context),
    any: parseGateArray(table, "any", context),
    not: parseGateArray(table, "not", context),
    contains: optionalStringArray(table, "contains", context) ?? [],
    regex: optionalStringArray(table, "regex", context) ?? [],
    lineRegex: optionalStringArray(table, "line_regex", context) ?? [],
  };
}

function parseGateArray(table: TomlTable, key: string, context: string): ManifestGate[] {
  const value = table[key];
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(`${context}: ${key} must be an array`);
  return value.map((entry, index) => {
    const gateTable = expectTable(entry, `${context}.${key}[${index}]`);
    assertKnownKeys(
      gateTable,
      ["all", "any", "not", "contains", "regex", "line_regex"],
      `${context}.${key}[${index}]`,
    );
    return parseGate(gateTable, `${context}.${key}[${index}]`);
  });
}

function parseState(value: string, context: string): AgentScreenState {
  switch (value) {
    case "idle":
    case "working":
    case "blocked":
    case "unknown":
      return value;
    default:
      throw new Error(`${context}: unknown state ${JSON.stringify(value)}`);
  }
}

export function detectAgentWithOsc(
  agent: DetectedAgentId,
  input: DetectionInput,
): DetectionExplain {
  return explainAgentWithOsc(agent, input);
}

export function explainAgentWithOsc(
  agent: DetectedAgentId,
  input: DetectionInput,
): DetectionExplain {
  const loaded = loadManifest(agent);
  if (!loaded) {
    return fallbackExplain(agent, null, false);
  }
  const evaluatedRules: EvaluatedRule[] = [];
  let matched: { rule: ManifestRule; region: string } | null = null;
  for (const compiled of loaded.rules) {
    const regionText = region(input, compiled.rule.region);
    const matchedRule = compiledRuleMatches(compiled.gate, regionText);
    const state = compiled.rule.state ?? "unknown";
    evaluatedRules.push({
      id: compiled.rule.id,
      priority: compiled.rule.priority,
      region: compiled.rule.region,
      evidence: ruleEvidence(compiled.rule, regionText),
      state,
      matched: matchedRule,
    });
    if (!matchedRule) continue;
    if (matched && matched.rule.priority >= compiled.rule.priority) continue;
    matched = { rule: compiled.rule, region: compiled.rule.region };
  }

  if (!matched) {
    return fallbackExplain(agent, { loaded, evaluatedRules }, true);
  }

  const state = matched.rule.state ?? "unknown";
  const skipStateUpdate = matched.rule.skipStateUpdate;
  return {
    agent: agentPathLabel(agent),
    state,
    manifestSource: "bundled",
    matchedRule: {
      id: matched.rule.id,
      priority: matched.rule.priority,
      region: matched.region,
      state,
    },
    screenDetectionSkipped: false,
    visibleIdle: matched.rule.visibleIdle && state === "idle",
    visibleBlocker: matched.rule.visibleBlocker && state === "blocked",
    visibleWorking: matched.rule.visibleWorking && state === "working",
    skipStateUpdate,
    skippedUpdateReason: skipStateUpdate ? `matched_rule:${matched.rule.id}` : null,
    fallbackReason: null,
    evaluatedRules,
    warning: null,
    manifestVersion: loaded.manifest.version,
  };
}

export function explainAgentLabelWithOsc(label: string, input: DetectionInput): DetectionExplain {
  const agent = parseAgentLabel(label);
  if (!agent) {
    return unknownAgentExplain(label);
  }
  return explainAgentWithOsc(agent, input);
}

export function unknownAgentExplain(label: string): DetectionExplain {
  return {
    agent: label,
    state: "unknown",
    manifestSource: null,
    matchedRule: null,
    screenDetectionSkipped: false,
    visibleIdle: false,
    visibleBlocker: false,
    visibleWorking: false,
    skipStateUpdate: false,
    skippedUpdateReason: null,
    fallbackReason: "unknown_agent",
    evaluatedRules: [],
    warning: null,
    manifestVersion: null,
  };
}

function fallbackExplain(
  agent: DetectedAgentId,
  context: { loaded: LoadedManifest; evaluatedRules: EvaluatedRule[] } | null,
  includeRules: boolean,
): DetectionExplain {
  return {
    agent: agentPathLabel(agent),
    state: "idle",
    manifestSource: context ? "bundled" : null,
    matchedRule: null,
    screenDetectionSkipped: false,
    visibleIdle: false,
    visibleBlocker: false,
    visibleWorking: false,
    skipStateUpdate: false,
    skippedUpdateReason: null,
    fallbackReason: DEFAULT_KNOWN_AGENT_IDLE_FALLBACK,
    evaluatedRules: includeRules && context ? context.evaluatedRules : [],
    warning: null,
    manifestVersion: context?.loaded.manifest.version ?? null,
  };
}

export function loadManifest(agent: DetectedAgentId): LoadedManifest | null {
  if (manifestCache.has(agent)) return manifestCache.get(agent) ?? null;
  const raw = BUNDLED_AGENT_MANIFESTS[manifestKeyForAgent(agent)];
  if (!raw) {
    manifestCache.set(agent, null);
    return null;
  }
  const manifest = parseAgentManifestToml(raw);
  const rules = compileRules(manifest);
  const loaded = { manifest, rules };
  manifestCache.set(agent, loaded);
  return loaded;
}

export function bundledManifestIds(): string[] {
  return Object.keys(BUNDLED_AGENT_MANIFESTS);
}

export function manifestAgentIdFromKey(key: string): DetectedAgentId | null {
  const label = key === "antigravity" ? "agy" : key === "github-copilot" ? "copilot" : key;
  return isAgentDefinitionId(label) ? label : null;
}

function compileRules(manifest: AgentManifest): CompiledRule[] {
  return manifest.rules.map((rule) => ({
    rule,
    gate: compileGate(manifestGateFromRule(rule)),
  }));
}

function manifestGateFromRule(rule: ManifestRule): ManifestGate {
  return {
    all: rule.all,
    any: rule.any,
    not: rule.not,
    contains: rule.contains,
    regex: rule.regex,
    lineRegex: rule.lineRegex,
  };
}

function compileGate(gate: ManifestGate): CompiledGate {
  return {
    all: gate.all.map(compileGate),
    any: gate.any.map(compileGate),
    not: gate.not.map(compileGate),
    contains: gate.contains.map((value) => value.toLowerCase()),
    regex: gate.regex.map(compileRustRegex),
    lineRegex: gate.lineRegex.map(compileRustRegex),
  };
}

export function compileRustRegex(pattern: string): RegExp {
  let flags = "";
  let source = pattern;
  while (true) {
    const match = /^\(\?([imsxU-]+)\)/.exec(source);
    if (!match) break;
    for (const flag of match[1]!) {
      if (flag === "i" || flag === "m" || flag === "s") flags += flag;
    }
    source = source.slice(match[0].length);
  }
  source = source.replace(/\\x\{([0-9a-fA-F]+)\}/g, (_whole, hex: string) =>
    String.fromCodePoint(Number.parseInt(hex, 16)),
  );
  source = source.replace(/\\A/g, "(?<![\\s\\S])").replace(/\\z/g, "(?![\\s\\S])");
  const uniqueFlags = Array.from(new Set(flags.split(""))).join("");
  try {
    return new RegExp(source, uniqueFlags);
  } catch (error) {
    throw new Error(`Invalid regex ${JSON.stringify(pattern)}: ${String(error)}`, {
      cause: error,
    });
  }
}

function compiledRuleMatches(rule: CompiledGate, text: string): boolean {
  return compiledGateMatches(rule, text, text.toLowerCase());
}

function compiledGateMatches(gate: CompiledGate, text: string, lowerText: string): boolean {
  if (!gate.contains.every((needle) => lowerText.includes(needle))) return false;
  if (!gate.regex.every((regex) => regex.test(text))) return false;
  if (!gate.lineRegex.every((regex) => matchesAnyLine(regex, text))) return false;
  if (!gate.all.every((nested) => compiledGateMatches(nested, text, lowerText))) return false;
  if (
    gate.any.length > 0 &&
    !gate.any.some((nested) => compiledGateMatches(nested, text, lowerText))
  ) {
    return false;
  }
  if (gate.not.some((nested) => compiledGateMatches(nested, text, lowerText))) return false;
  return true;
}

function matchesAnyLine(regex: RegExp, text: string): boolean {
  for (const line of text.split(/\r?\n/)) {
    if (regex.test(line)) return true;
  }
  return false;
}

function ruleEvidence(rule: ManifestRule, regionText: string): RuleEvidence {
  return {
    contains: [...rule.contains],
    regex: [...rule.regex],
    lineRegex: [...rule.lineRegex],
    allCount: rule.all.length,
    anyCount: rule.any.length,
    notCount: rule.not.length,
    regionBytes: Buffer.byteLength(regionText, "utf8"),
    regionPreview: boundedPreview(regionText),
  };
}

function boundedPreview(text: string): string {
  const chars = Array.from(text);
  if (chars.length <= 240) return text;
  return `${chars.slice(0, 240).join("")}...`;
}

const TOP_REGION_ENGINE_VERSION = 3;
const MAX_TOP_REGION_LINE_COUNT = 65_535;

export function region(input: DetectionInput, spec: string): string {
  const trimmed = spec.trim();
  if (trimmed === "osc_title") return input.oscTitle;
  if (trimmed === "osc_progress") return input.oscProgress;
  const content = input.screen;
  switch (trimmed) {
    case "whole_recent":
      return content;
    case "after_last_prompt_marker":
      return afterLastPromptMarker(content);
    case "before_current_prompt_marker":
      return beforeCurrentPromptMarker(content);
    case "whole_recent_without_current_prompt_marker":
      return wholeRecentWithoutCurrentPromptMarker(content);
    case "current_prompt_block_marker":
      return currentPromptBlockMarker(content) ?? "";
    case "after_current_prompt_block_marker":
      return afterCurrentPromptBlockMarker(content) ?? "";
    case "prompt_box_body":
      return promptBoxBody(content) ?? "";
    case "above_prompt_box":
      return abovePromptBox(content);
    case "last_non_empty_above_prompt_box":
      return lastNonEmptyLine(abovePromptBox(content));
    case "after_last_horizontal_rule":
      return afterLastHorizontalRule(content);
    default:
      break;
  }
  const bottomLineCount = regionCount(trimmed, "bottom_lines");
  if (bottomLineCount !== undefined) return bottomLines(content, bottomLineCount);
  const bottomNonEmptyCount = regionCount(trimmed, "bottom_non_empty_lines");
  if (bottomNonEmptyCount !== undefined) {
    return bottomNonEmptyLines(content, bottomNonEmptyCount);
  }
  const topNonEmptyCount = topRegionCount(trimmed);
  if (topNonEmptyCount !== undefined) return topNonEmptyLines(content, topNonEmptyCount);
  return "";
}

function regionCount(spec: string, name: string): number | undefined {
  const prefix = `${name}(`;
  if (!spec.startsWith(prefix) || !spec.endsWith(")")) return undefined;
  const raw = spec.slice(prefix.length, -1);
  if (!/^\d+$/.test(raw)) return undefined;
  return Number.parseInt(raw, 10);
}

function topRegionCount(spec: string): number | undefined {
  const count = regionCount(spec, "top_non_empty_lines");
  if (count === undefined || count > MAX_TOP_REGION_LINE_COUNT) return undefined;
  return count;
}

function bottomLines(content: string, count: number): string {
  const lines = content.split(/\r?\n/);
  const start = Math.max(0, lines.length - count);
  return sliceFromLineIndex(content, lines, start);
}

function bottomNonEmptyLines(content: string, count: number): string {
  const lines = content.split(/\r?\n/);
  let startIndex = -1;
  let seen = 0;
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    if (lines[index]!.trim().length === 0) continue;
    seen += 1;
    startIndex = index;
    if (seen === count) break;
  }
  if (startIndex === -1) return "";
  return sliceFromLineIndex(content, lines, startIndex);
}

function topNonEmptyLines(content: string, count: number): string {
  const lines = content.split(/\r?\n/);
  let endIndex = -1;
  let seen = 0;
  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index]!.trim().length === 0) continue;
    seen += 1;
    endIndex = index;
    if (seen === count) break;
  }
  if (endIndex === -1) return "";
  return content.slice(0, lineStartOffset(lines, endIndex + 1));
}

function afterLastPromptMarker(content: string): string {
  const lines = content.split(/\r?\n/);
  let index = -1;
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (isCodexPromptLine(lines[i]!)) {
      index = i;
      break;
    }
  }
  if (index === -1) return content;
  return sliceFromLineIndex(content, lines, index + 1);
}

function beforeCurrentPromptMarker(content: string): string {
  const lines = content.split(/\r?\n/);
  const index = currentCodexPromptIndex(lines);
  if (index === undefined) return content;
  return content.slice(0, lineStartOffset(lines, index));
}

function wholeRecentWithoutCurrentPromptMarker(content: string): string {
  const lines = content.split(/\r?\n/);
  return currentCodexPromptIndex(lines) !== undefined ? "" : content;
}

function currentPromptBlockMarker(content: string): string | undefined {
  const lines = content.split(/\r?\n/);
  const promptIndex = currentCodexPromptIndex(lines);
  if (promptIndex === undefined) return undefined;
  for (let index = promptIndex - 1; index >= 0; index -= 1) {
    if (isCodexBlockMarkerLine(lines[index]!)) return lines[index]!;
  }
  return undefined;
}

function afterCurrentPromptBlockMarker(content: string): string | undefined {
  const lines = content.split(/\r?\n/);
  const promptIndex = currentCodexPromptIndex(lines);
  if (promptIndex === undefined) return undefined;
  for (let index = promptIndex - 1; index >= 0; index -= 1) {
    if (isCodexBlockMarkerLine(lines[index]!)) return sliceFromLineIndex(content, lines, index);
  }
  return undefined;
}

function currentCodexPromptIndex(lines: string[]): number | undefined {
  let promptIndex: number | undefined;
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    if (isCodexPromptLine(lines[index]!)) {
      promptIndex = index;
      break;
    }
  }
  if (promptIndex === undefined) return undefined;
  for (let index = promptIndex + 1; index < lines.length; index += 1) {
    if (isCodexBlockMarkerLine(lines[index]!)) return undefined;
  }
  return promptIndex;
}

function isCodexPromptLine(line: string): boolean {
  return line === "›" || line.startsWith("› ");
}

function isCodexBlockMarkerLine(line: string): boolean {
  return (
    line.startsWith("•") || line.startsWith("■") || line.startsWith("✗") || line.startsWith("✓")
  );
}

function promptBoxBody(content: string): string | undefined {
  const lines = content.split(/\r?\n/);
  const top = promptBoxTopBorderIndex(lines);
  if (top === undefined) return undefined;
  const start = lineStartOffset(lines, top + 1);
  let endIndex = lines.length;
  for (let index = top + 1; index < lines.length; index += 1) {
    if (isHorizontalRule(lines[index]!)) {
      endIndex = index;
      break;
    }
  }
  const end = lineStartOffset(lines, endIndex);
  return content.slice(Math.min(start, content.length), Math.min(end, content.length));
}

function abovePromptBox(content: string): string {
  const lines = content.split(/\r?\n/);
  const top = promptBoxTopBorderIndex(lines);
  if (top === undefined) return content;
  return content.slice(0, Math.min(lineStartOffset(lines, top), content.length));
}

function afterLastHorizontalRule(content: string): string {
  let lastRuleEnd = 0;
  let offset = 0;
  for (const line of content.split(/\r?\n/)) {
    const nextOffset = offset + line.length + 1;
    if (isHorizontalRule(line)) lastRuleEnd = Math.min(nextOffset, content.length);
    offset = nextOffset;
  }
  return content.slice(lastRuleEnd);
}

function lastNonEmptyLine(content: string): string {
  const lines = content.split(/\r?\n/);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    if (lines[index]!.trim().length > 0) return lines[index]!;
  }
  return "";
}

function promptBoxTopBorderIndex(lines: string[]): number | undefined {
  let borderCount = 0;
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    if (!isHorizontalRule(lines[index]!)) continue;
    borderCount += 1;
    if (borderCount === 2) return index;
  }
  return undefined;
}

function isHorizontalRule(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length === 0) return false;
  let ruleChars = 0;
  while (ruleChars < trimmed.length && trimmed[ruleChars] === "─") ruleChars += 1;
  if (ruleChars === 0) return false;
  const suffix = trimmed.slice(ruleChars).trimStart();
  return suffix.length === 0 || ruleChars >= 3;
}

function sliceFromLineIndex(content: string, lines: string[], index: number): string {
  const offset = lineStartOffset(lines, index);
  return content.slice(Math.min(offset, content.length));
}

function lineStartOffset(lines: string[], index: number): number {
  let offset = 0;
  const limit = Math.min(index, lines.length);
  for (let i = 0; i < limit; i += 1) offset += lines[i]!.length + 1;
  return offset;
}

export function explainToJson(explain: DetectionExplain): Record<string, unknown> {
  return {
    agent: explain.agent,
    state: explain.state,
    manifest_source: explain.manifestSource,
    manifest_version: explain.manifestVersion,
    matched_rule: explain.matchedRule
      ? {
          id: explain.matchedRule.id,
          priority: explain.matchedRule.priority,
          region: explain.matchedRule.region,
          state: explain.matchedRule.state,
        }
      : null,
    screen_detection_skipped: explain.screenDetectionSkipped,
    visible_idle: explain.visibleIdle,
    visible_blocker: explain.visibleBlocker,
    visible_working: explain.visibleWorking,
    skip_state_update: explain.skipStateUpdate,
    skipped_update_reason: explain.skippedUpdateReason,
    fallback_reason: explain.fallbackReason,
    warning: explain.warning,
    evaluated_rules: explain.evaluatedRules.map((rule) => ({
      id: rule.id,
      priority: rule.priority,
      region: rule.region,
      state: rule.state,
      matched: rule.matched,
      evidence: {
        contains: rule.evidence.contains,
        regex: rule.evidence.regex,
        line_regex: rule.evidence.lineRegex,
        all_count: rule.evidence.allCount,
        any_count: rule.evidence.anyCount,
        not_count: rule.evidence.notCount,
        region_bytes: rule.evidence.regionBytes,
        region_preview: rule.evidence.regionPreview,
      },
    })),
  };
}

function assertKnownKeys(table: TomlTable, allowed: readonly string[], context: string): void {
  const allowedSet = new Set(allowed);
  for (const key of Object.keys(table)) {
    if (!allowedSet.has(key)) throw new Error(`${context}: unknown key ${JSON.stringify(key)}`);
  }
}

function expectTable(value: TomlValue | undefined, context: string): TomlTable {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${context}: expected a table`);
  }
  return value as TomlTable;
}

function requiredString(table: TomlTable, key: string, context: string): string {
  const value = table[key];
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`${context}: ${key} must be a non-empty string`);
  }
  return value;
}

function optionalString(table: TomlTable, key: string, context: string): string | undefined {
  const value = table[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new Error(`${context}: ${key} must be a string`);
  return value;
}

function optionalNumber(table: TomlTable, key: string, context: string): number | undefined {
  const value = table[key];
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new Error(`${context}: ${key} must be an integer`);
  }
  return value;
}

function optionalBoolean(table: TomlTable, key: string, context: string): boolean | undefined {
  const value = table[key];
  if (value === undefined) return undefined;
  if (typeof value !== "boolean") throw new Error(`${context}: ${key} must be a boolean`);
  return value;
}

function optionalStringArray(table: TomlTable, key: string, context: string): string[] | undefined {
  const value = table[key];
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || !value.every((entry) => typeof entry === "string")) {
    throw new Error(`${context}: ${key} must be an array of strings`);
  }
  return value as string[];
}

export { TOP_REGION_ENGINE_VERSION as TOP_NON_EMPTY_LINES_ENGINE_VERSION };
