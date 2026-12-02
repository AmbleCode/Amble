import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import {
  PROJECT_DATA_DIRECTORIES,
  PROJECT_DATA_DIRECTORY,
} from "@getpaseo/protocol/project-data-folder";

export type ProjectMemoryClient = Pick<DaemonClient, "listDirectory"> &
  Partial<Pick<DaemonClient, "readFile" | "writeFile" | "createFileEntry" | "getCheckoutStatus">>;

export interface JsonSnapshot<T> {
  brief: T;
  revision: string | null;
  modifiedAt: string | null;
}

/** Internal adapter over the existing authorized, revision-checked filesystem port. */
export function ownedMemoryFile<T>(
  client: ProjectMemoryClient,
  cwd: string,
  fileName: string,
  schema: { parse(value: unknown): T },
  empty: () => T,
  maxBytes: number,
) {
  /**
   * The file stays in the folder that holds it: `.amble/`, else a pre-rename `.lyre/` (which an
   * older host keeps reading), else `.amble/` for a new one. See ADR 0117.
   */
  const locate = async (): Promise<string | null> => {
    const root = await client.listDirectory(cwd, ".");
    for (const name of PROJECT_DATA_DIRECTORIES) {
      const directory = root.entries.find((entry) => entry.name === name);
      if (!directory) continue;
      if (directory.kind !== "directory") throw new Error("PROJECT_BRIEF_STORAGE_INVALID");
      const files = await client.listDirectory(cwd, name);
      if (files.entries.some((entry) => entry.name === fileName)) return name;
    }
    return null;
  };
  const load = async (): Promise<JsonSnapshot<T>> => {
    if (!client.readFile) throw new Error("PROJECT_BRIEF_HOST_UNAVAILABLE");
    const folder = await locate();
    if (!folder) return { brief: empty(), revision: null, modifiedAt: null };
    const path = `${folder}/${fileName}`;
    const file = await client.readFile(cwd, path, undefined, maxBytes);
    if (file.kind !== "text" || file.size > maxBytes || file.bytes.length > maxBytes)
      throw new Error("PROJECT_BRIEF_STORAGE_INVALID");
    if (!file.revision) throw new Error("PROJECT_BRIEF_REVISION_UNAVAILABLE");
    const text = new TextDecoder("utf-8", { fatal: true }).decode(file.bytes);
    const brief = text === "" ? empty() : schema.parse(JSON.parse(text));
    return { brief, revision: file.revision, modifiedAt: file.modifiedAt };
  };
  return {
    load,
    async save(brief: T, expected: JsonSnapshot<T>): Promise<JsonSnapshot<T>> {
      if (!client.readFile || !client.writeFile || !client.createFileEntry)
        throw new Error("PROJECT_BRIEF_HOST_UNAVAILABLE");
      const content = JSON.stringify(schema.parse(brief), null, 2) + "\n";
      if (new TextEncoder().encode(content).length > maxBytes)
        throw new Error("PROJECT_BRIEF_LIMIT_EXCEEDED");
      let base = expected;
      const folder = (await locate()) ?? PROJECT_DATA_DIRECTORY;
      const path = `${folder}/${fileName}`;
      if (!base.revision) {
        const root = await client.listDirectory(cwd, ".");
        if (!root.entries.some((entry) => entry.name === folder)) {
          const directory = await client.createFileEntry({
            cwd,
            parentPath: ".",
            name: folder,
            kind: "directory",
          });
          if (!directory.success) throw new Error("PROJECT_BRIEF_CREATE_FAILED");
        }
        const created = await client.createFileEntry({
          cwd,
          parentPath: folder,
          name: fileName,
          kind: "file",
        });
        if (!created.success) throw new Error("PROJECT_BRIEF_CONFLICT");
        const file = await client.readFile(cwd, path, undefined, maxBytes);
        // Never adopt an intervening writer's bytes/revision after exclusive creation.
        if (file.size !== 0 || file.bytes.length !== 0) throw new Error("PROJECT_BRIEF_CONFLICT");
        if (file.kind !== "text") throw new Error("PROJECT_BRIEF_STORAGE_INVALID");
        if (!file.revision?.trim() || !Number.isFinite(Date.parse(file.modifiedAt)))
          throw new Error("PROJECT_BRIEF_REVISION_UNAVAILABLE");
        base = { brief: empty(), revision: file.revision, modifiedAt: file.modifiedAt };
      }
      if (!base.revision || !base.modifiedAt) throw new Error("PROJECT_BRIEF_REVISION_UNAVAILABLE");
      const result = await client.writeFile({
        cwd,
        path,
        content,
        expectedRevision: base.revision,
        expectedModifiedAt: base.modifiedAt,
      });
      if (result.status !== "written")
        throw new Error(
          result.status === "conflict" ? "PROJECT_BRIEF_CONFLICT" : "PROJECT_BRIEF_SAVE_FAILED",
        );
      return load();
    },
  };
}
