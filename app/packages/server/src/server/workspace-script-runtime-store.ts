// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { stripVTControlCharacters } from "node:util";
import { WorkspaceScriptExecutionHistory } from "../features/diagnostics/workspace-script-diagnostics/index.js";
import type { TerminalSession } from "../terminal/terminal.js";
import type { WorkspaceServiceHintStore } from "./workspace-service-hints.js";

export interface ScriptRuntimeEntry {
  workspaceId: string;
  scriptName: string;
  type: "script" | "service";
  lifecycle: "running" | "stopped";
  terminalId: string;
  exitCode: number | null;
  executionId?: string;
  // Modified by Amble: bounded diagnostics survive disposal of an exited terminal.
  outputTail?: string;
  port?: number | null;
}

export interface RunningServiceRuntimeEntry extends ScriptRuntimeEntry {
  type: "service";
  lifecycle: "running";
  port: number;
}

interface RuntimeEntryKey {
  workspaceId: string;
  scriptName: string;
}

function isRunningService(entry: ScriptRuntimeEntry): entry is RunningServiceRuntimeEntry {
  return (
    entry.type === "service" &&
    entry.lifecycle === "running" &&
    typeof entry.port === "number" &&
    entry.port > 0
  );
}

export class WorkspaceScriptRuntimeStore {
  /** Present when the daemon persists enough to reattach to services across a restart. */
  readonly serviceHints: WorkspaceServiceHintStore | null;
  constructor(options?: { serviceHints?: WorkspaceServiceHintStore }) {
    this.serviceHints = options?.serviceHints ?? null;
  }
  private readonly executions = new WorkspaceScriptExecutionHistory();
  private readonly listeners = new Set<() => void>();
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  private readonly keyedListeners = new Set<(key: RuntimeEntryKey) => void>();
  /** Keyed change feed for per-script consumers such as event responsibilities. */
  onChanged(listener: (key: RuntimeEntryKey) => void): () => void {
    this.keyedListeners.add(listener);
    return () => {
      this.keyedListeners.delete(listener);
    };
  }
  private changed(key?: RuntimeEntryKey): void {
    for (const listener of this.listeners) listener();
    if (key) {
      const target = { workspaceId: key.workspaceId, scriptName: key.scriptName };
      for (const listener of this.keyedListeners) listener(target);
    }
  }

  private readonly entries = new Map<string, ScriptRuntimeEntry>();
  private readonly scriptsByWorkspace = new Map<string, Set<string>>();

  get(key: RuntimeEntryKey): ScriptRuntimeEntry | null {
    const entry = this.entries.get(this.toEntryKey(key));
    return entry ? { ...entry } : null;
  }

  set(entry: ScriptRuntimeEntry & { terminationRequested?: boolean }): void {
    const workspaceKey = this.toWorkspaceKey(entry.workspaceId);
    const entryKey = this.toEntryKey(entry);
    const previous = this.entries.get(entryKey);
    if (
      entry.lifecycle === "stopped" &&
      previous?.lifecycle === "running" &&
      previous.terminalId !== entry.terminalId
    )
      return;
    if (previous) {
      this.removeScriptFromWorkspaceIndex(previous.workspaceId, previous.scriptName);
    }

    const executionId = this.resolveExecutionId(entry, previous);
    if (entry.lifecycle === "stopped" && executionId)
      this.executions.finish(executionId, entry.exitCode, entry.outputTail);

    // Preserve the OS code in exact-run history, but a requested shutdown is not
    // a script failure. The existing nullable status keeps older clients neutral.
    const { terminationRequested, ...runtimeEntry } = entry;
    this.entries.set(entryKey, {
      ...runtimeEntry,
      exitCode: terminationRequested ? null : entry.exitCode,
      ...(executionId ? { executionId } : {}),
      ...(entry.outputTail === undefined ? {} : { outputTail: entry.outputTail.slice(-16000) }),
    });
    this.addScriptToWorkspaceIndex(workspaceKey, entry.scriptName);
    if (
      !previous ||
      previous.terminalId !== entry.terminalId ||
      previous.lifecycle !== entry.lifecycle ||
      previous.executionId !== executionId
    ) {
      this.changed(entry);
    }
  }

  private resolveExecutionId(
    entry: ScriptRuntimeEntry,
    previous: ScriptRuntimeEntry | undefined,
  ): string | undefined {
    if (entry.lifecycle === "running") {
      if (previous?.lifecycle === "running" && previous.terminalId === entry.terminalId)
        return previous.executionId ?? this.executions.begin(entry);
      return this.executions.begin(entry);
    }
    if (previous?.terminalId === entry.terminalId) return previous.executionId;
    return undefined;
  }

  remove(key: RuntimeEntryKey): void {
    const entryKey = this.toEntryKey(key);
    const existing = this.entries.get(entryKey);
    if (!existing) {
      return;
    }

    this.entries.delete(entryKey);
    if (existing.lifecycle === "running" && existing.executionId)
      this.executions.abort(existing.executionId);
    this.removeScriptFromWorkspaceIndex(existing.workspaceId, existing.scriptName);
    this.changed(existing);
  }

  listForWorkspace(workspaceId: string): ScriptRuntimeEntry[] {
    const scriptNames = this.scriptsByWorkspace.get(this.toWorkspaceKey(workspaceId));
    if (!scriptNames) {
      return [];
    }

    const entries: ScriptRuntimeEntry[] = [];
    for (const scriptName of scriptNames) {
      const entry = this.entries.get(
        this.toEntryKey({
          workspaceId,
          scriptName,
        }),
      );
      if (entry) {
        entries.push({ ...entry });
      }
    }
    return entries;
  }

  listRunningServices(): RunningServiceRuntimeEntry[] {
    const services: RunningServiceRuntimeEntry[] = [];
    for (const entry of this.entries.values()) {
      if (isRunningService(entry)) {
        services.push({ ...entry });
      }
    }
    return services;
  }

  listRunningServicesForWorkspace(workspaceId: string): RunningServiceRuntimeEntry[] {
    return this.listForWorkspace(workspaceId).filter(isRunningService);
  }

  removeForWorkspace(workspaceId: string): void {
    for (const entry of this.listForWorkspace(workspaceId)) {
      this.remove(entry);
    }
    this.scriptsByWorkspace.delete(this.toWorkspaceKey(workspaceId));
    this.executions.removeWorkspace(workspaceId);
    this.changed();
  }

  attachExecutionOutput(key: RuntimeEntryKey, terminal: TerminalSession): void {
    const current = this.get(key);
    if (
      current?.lifecycle === "running" &&
      current.terminalId === terminal.id &&
      current.executionId
    )
      this.executions.attach(current.executionId, terminal);
  }

  waitForPreviousExecutionCapture(key: RuntimeEntryKey): Promise<void> {
    return this.executions.waitForPrevious(key.workspaceId, key.scriptName);
  }

  waitForExecutionCapture(executionId: string): Promise<void> {
    return this.executions.waitFor(executionId);
  }

  /**
   * A script whose shell is reused stops without a terminal exit, so its retained output comes
   * from what this run printed. False when a newer run has taken its place.
   */
  retainExecutionOutput(key: RuntimeEntryKey, executionId: string): boolean {
    const current = this.entries.get(this.toEntryKey(key));
    if (current?.executionId !== executionId || current.lifecycle !== "stopped") return false;
    const transcript = this.executions.get(key.workspaceId, executionId)?.transcript;
    const lines = stripVTControlCharacters(transcript ?? "")
      .replace(/\r+\n/g, "\n")
      .replace(/\r/g, "\n")
      .trimEnd();
    if (!lines) return false;
    this.entries.set(this.toEntryKey(key), { ...current, outputTail: lines.slice(-16000) });
    this.changed(current);
    return true;
  }

  listExecutions(workspaceId: string, scriptName: string) {
    return this.executions.list(workspaceId, scriptName);
  }

  getExecution(workspaceId: string, executionId: string) {
    return this.executions.get(workspaceId, executionId);
  }

  dispose(): void {
    this.executions.dispose();
    this.listeners.clear();
    this.entries.clear();
    this.scriptsByWorkspace.clear();
  }

  isRunning(key: RuntimeEntryKey): boolean {
    return this.get(key)?.lifecycle === "running";
  }

  private addScriptToWorkspaceIndex(workspaceKey: string, scriptName: string): void {
    const scripts = this.scriptsByWorkspace.get(workspaceKey) ?? new Set<string>();
    scripts.add(scriptName);
    this.scriptsByWorkspace.set(workspaceKey, scripts);
  }

  private removeScriptFromWorkspaceIndex(workspaceId: string, scriptName: string): void {
    const workspaceKey = this.toWorkspaceKey(workspaceId);
    const scripts = this.scriptsByWorkspace.get(workspaceKey);
    if (!scripts) {
      return;
    }

    scripts.delete(scriptName);
    if (scripts.size === 0) {
      this.scriptsByWorkspace.delete(workspaceKey);
    }
  }

  private toEntryKey(key: RuntimeEntryKey): string {
    return `${this.toWorkspaceKey(key.workspaceId)}::${key.scriptName}`;
  }

  private toWorkspaceKey(workspaceId: string): string {
    return workspaceId;
  }
}
