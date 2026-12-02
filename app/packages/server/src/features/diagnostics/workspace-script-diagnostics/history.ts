import { randomUUID } from 'node:crypto';
import type { TerminalSession } from '../../../terminal/terminal.js';

const MAX_RUNS_PER_SCRIPT = 20;
const MAX_RUNS_TOTAL = 200;
const MAX_TRANSCRIPT_BYTES = 64 * 1024;

export interface WorkspaceScriptExecutionSummary {
  executionId: string;
  workspaceId: string;
  scriptName: string;
  type: 'script' | 'service';
  lifecycle: 'running' | 'stopped';
  terminalId: string;
  startedAt: number;
  endedAt: number | null;
  exitCode: number | null;
  transcriptAvailable: boolean;
  transcriptTruncated: boolean;
}

export interface WorkspaceScriptExecutionDetail extends WorkspaceScriptExecutionSummary {
  events: Array<{ at: number; kind: 'started' | 'stopped'; message: string }>;
  transcript: string | null;
}

interface RetainedRun {
  summary: WorkspaceScriptExecutionSummary;
  events: WorkspaceScriptExecutionDetail['events'];
  transcript: string;
  transcriptBytes: number;
  unsubscribe: (() => void) | null;
  terminal: TerminalSession | null;
  releaseCapture: (() => void) | null;
  captureSettled: Promise<void> | null;
}

function scriptKey(workspaceId: string, scriptName: string): string {
  return JSON.stringify([workspaceId, scriptName]);
}

function utf8Tail(value: string): string {
  const bytes = Buffer.from(value, 'utf8');
  let start = Math.max(0, bytes.length - MAX_TRANSCRIPT_BYTES);
  // Do not turn a partial leading code point into a replacement character
  // that would push the retained transcript beyond the byte ceiling.
  while (start < bytes.length && (bytes[start] & 0xc0) === 0x80) start++;
  return bytes.subarray(start).toString('utf8');
}

/** Daemon-owned, memory-bounded run history. No terminal process is retained. */
export class WorkspaceScriptExecutionHistory {
  private readonly runs = new Map<string, RetainedRun>();
  private readonly byScript = new Map<string, string[]>();

  begin(input: {
    workspaceId: string;
    scriptName: string;
    type: 'script' | 'service';
    terminalId: string;
  }): string {
    const executionId = randomUUID();
    const startedAt = Date.now();
    const summary: WorkspaceScriptExecutionSummary = {
      ...input,
      executionId,
      lifecycle: 'running',
      startedAt,
      endedAt: null,
      exitCode: null,
      transcriptAvailable: false,
      transcriptTruncated: false,
    };
    this.runs.set(executionId, {
      summary,
      events: [{ at: startedAt, kind: 'started', message: 'Script started' }],
      transcript: '',
      transcriptBytes: 0,
      unsubscribe: null,
      terminal: null,
      releaseCapture: null,
      captureSettled: null,
    });
    const key = scriptKey(input.workspaceId, input.scriptName);
    const ids = this.byScript.get(key) ?? [];
    for (const id of ids) this.runs.get(id)?.releaseCapture?.();
    ids.push(executionId);
    this.byScript.set(key, ids);
    while (ids.length > MAX_RUNS_PER_SCRIPT) this.forget(ids[0]);
    while (this.runs.size > MAX_RUNS_TOTAL) this.forget(this.runs.keys().next().value);
    return executionId;
  }

  attach(executionId: string, terminal: TerminalSession): void {
    const run = this.runs.get(executionId);
    if (!run || run.summary.lifecycle !== 'running' || run.summary.terminalId !== terminal.id)
      return;
    run.unsubscribe?.();
    run.terminal = terminal;
    run.summary.transcriptAvailable = true;
    run.unsubscribe = terminal.subscribe(
      (message) => {
        if (message.type === 'output') this.append(run, message.data);
      },
    );
  }

  finish(executionId: string, exitCode: number | null, outputTail?: string): void {
    const run = this.runs.get(executionId);
    if (!run || run.summary.lifecycle !== 'running') return;
    const endedAt = Date.now();
    run.summary.lifecycle = 'stopped';
    run.summary.endedAt = endedAt;
    run.summary.exitCode = exitCode;
    run.events.push({
      at: endedAt,
      kind: 'stopped',
      message: exitCode === null ? 'Script stopped' : `Script exited with code ${exitCode}`,
    });
    if (!run.terminal || !run.unsubscribe) {
      if (outputTail && !run.transcript.includes(outputTail)) this.append(run, outputTail);
      return;
    }
    // An OSC command-finished event can arrive while the terminal's final
    // output write is still queued. A snapshot-less subscription is a write
    // fence; keep only this run's capture until that write drains. The timer
    // releases it if an exited terminal cannot deliver the fence callback.
    let released = false;
    let unsubscribeFence: (() => void) | null = null;
    let resolveSettled: (() => void) | null = null;
    run.captureSettled = new Promise<void>((resolve) => {
      resolveSettled = resolve;
    });
    const timer = setTimeout(() => release(), 1000);
    timer.unref();
    const release = () => {
      if (released) return;
      released = true;
      clearTimeout(timer);
      if (outputTail && !run.transcript.includes(outputTail)) this.append(run, outputTail);
      run.unsubscribe?.();
      run.unsubscribe = null;
      run.terminal = null;
      unsubscribeFence?.();
      run.releaseCapture = null;
      resolveSettled?.();
      run.captureSettled = null;
    };
    run.releaseCapture = release;
    unsubscribeFence = run.terminal.subscribe(
      (message) => {
        if (message.type === 'snapshotReady') release();
      },
    );
    if (released) unsubscribeFence();
  }

  abort(executionId: string): void {
    this.forget(executionId);
  }

  waitForPrevious(workspaceId: string, scriptName: string): Promise<void> {
    const ids = this.byScript.get(scriptKey(workspaceId, scriptName));
    const latest = ids?.length ? this.runs.get(ids[ids.length - 1]) : null;
    return latest?.captureSettled ?? Promise.resolve();
  }

  waitFor(executionId: string): Promise<void> {
    return this.runs.get(executionId)?.captureSettled ?? Promise.resolve();
  }

  list(workspaceId: string, scriptName: string): WorkspaceScriptExecutionSummary[] {
    const ids = this.byScript.get(scriptKey(workspaceId, scriptName)) ?? [];
    return ids
      .slice()
      .reverse()
      .map((id) => this.runs.get(id)?.summary)
      .filter((item): item is WorkspaceScriptExecutionSummary => !!item)
      .map((item) => ({ ...item }));
  }

  get(workspaceId: string, executionId: string): WorkspaceScriptExecutionDetail | null {
    const run = this.runs.get(executionId);
    if (!run || run.summary.workspaceId !== workspaceId) return null;
    return {
      ...run.summary,
      events: run.events.map((event) => ({ ...event })),
      transcript: run.summary.transcriptAvailable ? run.transcript : null,
    };
  }

  removeWorkspace(workspaceId: string): void {
    for (const [id, run] of this.runs) {
      if (run.summary.workspaceId === workspaceId) this.forget(id);
    }
  }

  dispose(): void {
    for (const id of this.runs.keys()) this.forget(id);
  }

  private append(run: RetainedRun, data: string): void {
    if (!data) return;
    const chunk = Buffer.from(data, 'utf8');
    run.summary.transcriptAvailable = true;
    if (chunk.length > MAX_TRANSCRIPT_BYTES) {
      run.transcript = utf8Tail(data);
      run.transcriptBytes = Buffer.byteLength(run.transcript, 'utf8');
      run.summary.transcriptTruncated = true;
      return;
    }
    run.transcript += data;
    run.transcriptBytes += chunk.length;
    if (run.transcriptBytes > MAX_TRANSCRIPT_BYTES) {
      run.transcript = utf8Tail(run.transcript);
      run.transcriptBytes = Buffer.byteLength(run.transcript, 'utf8');
      run.summary.transcriptTruncated = true;
    }
  }

  private forget(executionId: string | undefined): void {
    if (!executionId) return;
    const run = this.runs.get(executionId);
    if (!run) return;
    run.releaseCapture?.();
    run.unsubscribe?.();
    this.runs.delete(executionId);
    const key = scriptKey(run.summary.workspaceId, run.summary.scriptName);
    const ids = this.byScript.get(key);
    if (!ids) return;
    const position = ids.indexOf(executionId);
    if (position >= 0) ids.splice(position, 1);
    if (ids.length === 0) this.byScript.delete(key);
  }
}
