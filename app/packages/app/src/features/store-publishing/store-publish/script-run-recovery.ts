import { useCallback, useSyncExternalStore } from "react";

interface ScriptRun {
  scriptId: string;
  pending: boolean;
  token: object;
}

/** Both Desktop and Custom refer to the same host operation. Keep uncertainty
 * through target changes and sheet remounts, without persisting commands or output. */
class ScriptRunRecovery {
  private runs = new Map<string, ScriptRun>();
  private listeners = new Set<() => void>();

  get(scope: string): ScriptRun | null {
    return this.runs.get(scope) ?? null;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private changed(): void {
    for (const listener of this.listeners) listener();
  }

  start(scope: string, scriptId: string): object | null {
    if (this.runs.has(scope)) return null;
    const token = {};
    this.runs.set(scope, { scriptId, token, pending: true });
    this.changed();
    return token;
  }

  finish(scope: string, token: object, unknown: boolean): void {
    const run = this.runs.get(scope);
    if (run?.token !== token) return;
    if (unknown) this.runs.set(scope, { ...run, pending: false });
    else this.runs.delete(scope);
    this.changed();
  }

  acknowledge(scope: string): boolean {
    if (this.runs.get(scope)?.pending) return false;
    this.runs.delete(scope);
    this.changed();
    return true;
  }

  clear(): void {
    this.runs.clear();
    this.changed();
  }
}

export const scriptRunRecovery = new ScriptRunRecovery();

export function useScriptRunRecovery(serverId: string, cwd: string) {
  const scope = JSON.stringify([serverId, cwd]);
  const getSnapshot = useCallback(() => scriptRunRecovery.get(scope), [scope]);
  const run = useSyncExternalStore(scriptRunRecovery.subscribe, getSnapshot, getSnapshot);
  return { scope, run };
}
