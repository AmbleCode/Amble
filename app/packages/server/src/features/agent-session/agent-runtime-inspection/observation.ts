import path from "node:path";
import { openRuntimeComponents, type RuntimeComponents } from "./components.js";

export interface RuntimeInspectionReport {
  version: 1;
  sessionId: string;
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
const safeName = (value: unknown): value is string =>
  typeof value === "string" && /^[a-zA-Z0-9_.-]{1,100}$/.test(value);

function toolOutcome(item: Record<string, unknown>): "succeeded" | "failed" | null {
  const result = record(item.result);
  if (item.status === "failed" || item.error != null || result?.isError === true) return "failed";
  return item.status === "completed" && item.result != null ? "succeeded" : null;
}

function hasControlCharacter(value: string): boolean {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  });
}

/** Capture existing native responses only. No I/O, provider requests or runtime ownership. */
export function openRuntimeInspection(
  cwd: string,
  now = () => new Date().toISOString(),
  configuredToolNames: string[] = [],
) {
  const configuredTools = configuredToolNames.filter(safeName).slice(0, 50);
  let engineVersion: string | undefined;
  let report: RuntimeInspectionReport | undefined;
  const completed = new Set<string>();
  const paths = /^[a-z]:[\\/]/i.test(cwd) ? path.win32 : path.posix;
  function sourceLabel(value: string): { scope: "project" | "external"; label: string } {
    // Lexical labels describe provider-reported sources, never grant a file read.
    if (!cwd || !paths.isAbsolute(value) || hasControlCharacter(value))
      return { scope: "external", label: "Outside workspace" };
    const relative = paths.relative(cwd, value).replaceAll("\\", "/");
    if (
      !relative ||
      relative.length > 240 ||
      paths.isAbsolute(relative) ||
      relative.split("/").some((part) => part === ".." || !/^[\w .@()-]+$/.test(part))
    )
      return { scope: "external", label: "Outside workspace" };
    return { scope: "project", label: relative };
  }
  const components = openRuntimeComponents(now, sourceLabel);
  function bind(sessionId: string) {
    if (report?.sessionId !== sessionId) {
      completed.clear();
      components.clear();
      report = {
        version: 1,
        sessionId,
        observedAt: now(),
        configuredTools,
        instructions: { status: "unknown", sources: [] },
        tools: [],
      };
    }
  }
  return {
    observeEngine(userAgent: unknown) {
      engineVersion =
        typeof userAgent === "string"
          ? /^[a-zA-Z0-9_.-]+\/(\d{1,5}\.\d{1,5}\.\d{1,5})(?:\s|$)/.exec(userAgent)?.[1]
          : undefined;
    },
    observeThreadResponse(response: unknown, sessionId: string) {
      if (!sessionId) return;
      bind(sessionId);
      const native = record(response);
      const sources = native?.instructionSources;
      const valid =
        Array.isArray(sources) &&
        sources.length <= 100 &&
        sources.every((value) => typeof value === "string" && value.length <= 4096);
      const labels = valid ? (sources as string[]).map(sourceLabel) : [];
      report = {
        version: 1,
        sessionId,
        observedAt: now(),
        configuredTools,
        instructions: {
          status: valid ? "reported" : "unknown",
          sources: labels.filter(
            (s, i) =>
              labels.findIndex((other) => other.scope === s.scope && other.label === s.label) === i,
          ),
        },
        tools: report?.sessionId === sessionId ? report.tools : [],
        ...(report?.components ? { components: report.components } : {}),
      };
    },
    observeToolItem(value: unknown, sessionId: string) {
      const item = record(value);
      if (!sessionId || item?.type !== "mcpToolCall" || !safeName(item.server)) return;
      if (typeof item.id !== "string" || item.id.length > 200) return;
      const outcome = toolOutcome(item);
      if (!outcome) return;
      bind(sessionId);
      const key = `${sessionId}:${item.id}`;
      if (completed.has(key)) return;
      completed.add(key);
      if (completed.size > 200) completed.delete(completed.values().next().value!);
      const timestamp = now();
      const tools = report!.tools.filter((tool) => tool.name !== item.server);
      tools.push({ name: item.server, outcome, observedAt: timestamp });
      report = { ...report!, observedAt: timestamp, tools: tools.slice(-50) };
    },
    observeCodexSkills(entries: unknown, sessionId: string, observedAt = now()) {
      if (!sessionId) return;
      bind(sessionId);
      components.observeCodexSkills(entries, observedAt);
      report!.components = components.snapshot();
    },
    observeCodexHooks(
      response: unknown,
      sessionId: string,
      status: "reported" | "unsupported" | "unknown" = "reported",
    ) {
      if (!sessionId || report?.sessionId !== sessionId) return;
      components.observeCodexHooks(response, cwd, status);
      report.components = components.snapshot();
      report.observedAt = now();
    },
    observeCodexHook(value: unknown, sessionId: string | null) {
      const message = record(value);
      if (
        !sessionId ||
        report?.sessionId !== sessionId ||
        message?.threadId !== sessionId ||
        !components.observeCodexHook(message)
      )
        return false;
      report.components = components.snapshot();
      report.observedAt = now();
      return true;
    },
    observeClaudeInit(
      value: unknown,
      sessionId: string,
      launch?: {
        settingSources: unknown;
        hookEvents: unknown;
      },
    ) {
      const message = record(value);
      if (
        !sessionId ||
        message?.type !== "system" ||
        message.session_id !== sessionId ||
        message.subtype !== "init"
      )
        return;
      bind(sessionId);
      engineVersion =
        typeof message.claude_code_version === "string" &&
        /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(message.claude_code_version)
          ? message.claude_code_version
          : undefined;
      components.observeClaudeInit(message);
      if (launch) components.observeClaudeLaunch(launch.settingSources, launch.hookEvents);
      report!.observedAt = now();
      report!.components = components.snapshot();
    },
    observeClaudeHook(value: unknown, sessionId: string | null) {
      const message = record(value);
      if (
        !sessionId ||
        report?.sessionId !== sessionId ||
        message?.type !== "system" ||
        message.session_id !== sessionId
      )
        return false;
      if (!components.observeHook(message)) return false;
      report.components = components.snapshot();
      report.observedAt = now();
      return true;
    },
    observeSkillInvocation(name: unknown, id: unknown, sessionId: string | null) {
      if (
        !sessionId ||
        report?.sessionId !== sessionId ||
        !components.observeSkillInvocation(name, id)
      )
        return false;
      report.components = components.snapshot();
      report.observedAt = now();
      return true;
    },
    observeClaudeSkillInvocation(value: unknown, sessionId: string | null) {
      const message = record(value);
      if (
        !sessionId ||
        report?.sessionId !== sessionId ||
        message?.type !== "assistant" ||
        message.session_id !== sessionId
      )
        return false;
      const content = record(message.message)?.content;
      if (!Array.isArray(content) || content.length > 100) return false;
      let changed = false;
      for (const entry of content) {
        const block = record(entry);
        if (block?.type === "tool_use" && block.name === "Skill") {
          changed =
            components.observeSkillInvocation(record(block.input)?.skill, block.id) || changed;
        }
      }
      if (changed) {
        report.components = components.snapshot();
        report.observedAt = now();
      }
      return changed;
    },
    snapshot(sessionId: string | null): RuntimeInspectionReport | undefined {
      return report && report.sessionId === sessionId
        ? structuredClone({ ...report, ...(engineVersion ? { engineVersion } : {}) })
        : undefined;
    },
    clear() {
      report = undefined;
      completed.clear();
      engineVersion = undefined;
      components.clear();
    },
  };
}
