import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * What a restarted daemon needs to reattach to a service whose terminal survived it:
 * the terminal worker outlives the daemon, but the runtime store and the port plan do not.
 */
export interface WorkspaceServiceHint {
  workspaceId: string;
  scriptName: string;
  terminalId: string;
  port: number;
}

interface HintKey {
  workspaceId: string;
  scriptName: string;
}

function toKey(key: HintKey): string {
  return JSON.stringify([key.workspaceId, key.scriptName]);
}

function isHint(value: unknown): value is WorkspaceServiceHint {
  if (typeof value !== "object" || value === null) return false;
  const hint = value as Record<string, unknown>;
  return (
    typeof hint.workspaceId === "string" &&
    typeof hint.scriptName === "string" &&
    typeof hint.terminalId === "string" &&
    typeof hint.port === "number" &&
    Number.isInteger(hint.port)
  );
}

/** Small file-backed map. A missing or unreadable file means no hints, never an error. */
export class WorkspaceServiceHintStore {
  private readonly hints = new Map<string, WorkspaceServiceHint>();

  constructor(private readonly filePath: string) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(filePath, "utf8"));
      if (Array.isArray(parsed)) {
        for (const item of parsed) if (isHint(item)) this.hints.set(toKey(item), item);
      }
    } catch {
      // First run or damaged file: start empty.
    }
  }

  get(key: HintKey): WorkspaceServiceHint | null {
    const hint = this.hints.get(toKey(key));
    return hint ? { ...hint } : null;
  }

  set(hint: WorkspaceServiceHint): void {
    this.hints.set(toKey(hint), { ...hint });
    this.persist();
  }

  remove(key: HintKey): void {
    if (this.hints.delete(toKey(key))) this.persist();
  }

  private persist(): void {
    try {
      mkdirSync(path.dirname(this.filePath), { recursive: true });
      const temporary = `${this.filePath}.tmp`;
      writeFileSync(temporary, JSON.stringify([...this.hints.values()]));
      renameSync(temporary, this.filePath);
    } catch {
      // Reattachment is best effort; a failed write only means a fresh start next time.
    }
  }
}
