import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

interface Approval {
  root: string;
  executable: string;
}

/**
 * Which language server programs someone allowed, for which folder. A different folder or a
 * different program asks again.
 */
export function createApprovalStore(file: string) {
  let pending: Promise<unknown> = Promise.resolve();

  async function read(): Promise<Approval[]> {
    try {
      const parsed = JSON.parse(await readFile(file, "utf8")) as { allowed?: unknown };
      if (!Array.isArray(parsed.allowed)) return [];
      return parsed.allowed.filter(
        (entry): entry is Approval =>
          typeof (entry as Approval)?.root === "string" &&
          typeof (entry as Approval)?.executable === "string",
      );
    } catch {
      // Missing or unreadable means nothing is allowed.
      return [];
    }
  }

  function change(edit: (allowed: Approval[]) => Approval[]): Promise<void> {
    const next = pending.then(async () => {
      const allowed = edit(await read());
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(`${file}.tmp`, JSON.stringify({ allowed }, null, 2), { mode: 0o600 });
      await rename(`${file}.tmp`, file);
      return undefined;
    });
    pending = next.catch(() => undefined);
    return next;
  }

  return {
    async allowedFor(root: string): Promise<ReadonlySet<string>> {
      await pending;
      return new Set((await read()).filter((a) => a.root === root).map((a) => a.executable));
    },
    allow: (root: string, executable: string) =>
      change((allowed) => [
        ...allowed.filter((a) => a.root !== root || a.executable !== executable),
        { root, executable },
      ]),
    forget: (root: string, executables: readonly string[]) =>
      change((allowed) =>
        allowed.filter((a) => a.root !== root || !executables.includes(a.executable)),
      ),
  };
}

export type ApprovalStore = ReturnType<typeof createApprovalStore>;
