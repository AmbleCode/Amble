import type { AgentRuntimeInfo } from "@getpaseo/protocol/agent-types";
import { readRuntimeComponents, type RuntimeComponents } from "./components";

export interface RuntimeEvidence {
  observedAt: string;
  instructions: {
    status: "reported" | "unknown";
    sources: Array<{ scope: "project" | "external"; label: string }>;
  };
  tools: Array<{ name: string; outcome: "succeeded" | "failed"; observedAt: string }>;
  configuredTools: string[];
  engineVersion?: string;
  components?: RuntimeComponents;
}
const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
const timestamp = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) &&
  Number.isFinite(Date.parse(value));

const safeName = (value: unknown): value is string =>
  typeof value === "string" && /^[a-zA-Z0-9_.-]{1,100}$/.test(value);

function readBoundedArray<T>(
  value: unknown,
  limit: number,
  read: (item: unknown) => T | null,
): T[] | null {
  if (!Array.isArray(value) || value.length > limit) return null;
  const items: T[] = [];
  for (const candidate of value) {
    const item = read(candidate);
    if (item === null) return null;
    items.push(item);
  }
  return items;
}

function readSource(value: unknown): RuntimeEvidence["instructions"]["sources"][number] | null {
  const source = record(value);
  if (source?.scope === "external") return { scope: "external", label: "Outside workspace" };
  if (source?.scope !== "project" || typeof source.label !== "string" || source.label.length > 240)
    return null;
  const valid = source.label
    .split("/")
    .every((part) => part !== "." && part !== ".." && /^[\w .@()-]+$/.test(part));
  return valid ? { scope: "project", label: source.label } : null;
}

function readInstructions(value: unknown): RuntimeEvidence["instructions"] | null {
  const instructions = record(value);
  if (!instructions || (instructions.status !== "reported" && instructions.status !== "unknown"))
    return null;
  const sources = readBoundedArray(instructions.sources, 100, readSource);
  if (!sources) return null;
  const unique = new Map(sources.map((source) => [`${source.scope}:${source.label}`, source]));
  return { status: instructions.status, sources: Array.from(unique.values()) };
}

function readTool(value: unknown): RuntimeEvidence["tools"][number] | null {
  const tool = record(value);
  if (!tool || !safeName(tool.name) || !timestamp(tool.observedAt)) return null;
  if (tool.outcome !== "succeeded" && tool.outcome !== "failed") return null;
  return { name: tool.name, outcome: tool.outcome, observedAt: tool.observedAt };
}

function validEngineVersion(value: unknown): value is string | undefined {
  return (
    value === undefined || (typeof value === "string" && /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(value))
  );
}

/** Fail closed for old peers, future contracts, malformed or differently scoped snapshots. */
export function readRuntimeEvidence(
  runtime: AgentRuntimeInfo | null | undefined,
): RuntimeEvidence | null {
  const report = record(runtime?.extra?.["lyre.runtimeInspection"]);
  if (
    !runtime?.sessionId ||
    report?.version !== 1 ||
    report.sessionId !== runtime.sessionId ||
    !timestamp(report.observedAt)
  )
    return null;
  const engineVersion = report.engineVersion;
  if (!validEngineVersion(engineVersion)) return null;
  const instructions = readInstructions(report.instructions);
  const tools = readBoundedArray(report.tools, 50, readTool);
  const configuredTools = readBoundedArray(report.configuredTools ?? [], 50, (value) =>
    safeName(value) ? value : null,
  );
  if (!instructions || !tools || !configuredTools) return null;
  const components =
    report.components === undefined ? undefined : readRuntimeComponents(report.components);
  if (components === null) return null;
  return {
    observedAt: report.observedAt,
    instructions,
    tools,
    configuredTools,
    ...(engineVersion ? { engineVersion } : {}),
    ...(components ? { components } : {}),
  };
}
