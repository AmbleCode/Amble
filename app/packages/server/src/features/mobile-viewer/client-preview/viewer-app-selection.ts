import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { PreviewTarget } from "./sessions.js";

const Target = z
  .object({ workspaceId: z.string().min(1).max(200), scriptName: z.string().min(1).max(200) })
  .strict();
const Store = z.object({ version: z.literal(1), targets: z.array(Target).max(256) }).strict();

/** Owner-selected web/build runtime; kept separate from strict legacy pairing records. */
export class ViewerAppSelection {
  private readonly file: string;
  private targets = new Map<string, PreviewTarget>();
  constructor(home: string) {
    this.file = path.join(home, "client-preview-viewer-apps.json");
    if (!existsSync(this.file)) return;
    try {
      if (statSync(this.file).size > 131072) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
      const saved = Store.parse(JSON.parse(readFileSync(this.file, "utf8")));
      this.targets = new Map(saved.targets.map((target) => [target.workspaceId, target]));
      if (this.targets.size !== saved.targets.length) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
    } catch {
      throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
    }
  }
  get(workspaceId: string): PreviewTarget | undefined {
    const target = this.targets.get(workspaceId);
    return target ? { ...target } : undefined;
  }
  list(): PreviewTarget[] {
    return [...this.targets.values()].map(({ workspaceId, scriptName }) => ({
      workspaceId,
      scriptName,
    }));
  }
  set(target: PreviewTarget, expectedScriptName: string | null): boolean {
    const parsed = Target.parse(target);
    const current = this.targets.get(parsed.workspaceId);
    if ((current?.scriptName ?? null) !== expectedScriptName)
      throw new Error("PREVIEW_TARGET_DENIED");
    if (current?.scriptName === parsed.scriptName) return false;
    const next = new Map(this.targets);
    next.set(parsed.workspaceId, parsed);
    const encoded = JSON.stringify(Store.parse({ version: 1, targets: [...next.values()] }));
    mkdirSync(path.dirname(this.file), { recursive: true });
    const temporary = `${this.file}.${randomUUID()}.tmp`;
    try {
      writeFileSync(temporary, encoded, { mode: 0o600 });
      renameSync(temporary, this.file);
      this.targets = next;
    } finally {
      rmSync(temporary, { force: true });
    }
    return true;
  }
}
