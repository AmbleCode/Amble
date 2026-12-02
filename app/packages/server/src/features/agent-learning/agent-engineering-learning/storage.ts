import { createHash } from "node:crypto";
import { z } from "zod";
import {
  readExplorerFileBytes,
  getExplorerFileVersion,
  importExplorerFile,
  createExplorerEntry,
} from "../../../server/file-explorer/index.js";
import {
  PROJECT_DATA_DIRECTORIES,
  PROJECT_DATA_DIRECTORY,
  projectDataPath,
} from "@getpaseo/protocol/project-data-folder";
import type { LearningProjectAccess } from "./contracts.js";
export const fingerprint = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
export async function authorize(access: LearningProjectAccess, write = false) {
  if (!access.current() || !(await access.authorize(write)) || !access.current())
    throw new Error("AGENT_ENGINEERING_DENIED");
}
export interface LearningFile<T> {
  data: T;
  revision: string | null;
}
/** Bounded CAS adapter over the existing project filesystem gateway; fixed owned relative names only. */
export function learningFile<T>(
  name:
    | "project-lessons.json"
    | "skill-effectiveness.json"
    | "project-brief.json"
    | "memory-scope.json"
    | "repository-brief.json",
  schema: z.ZodType<T>,
  empty: () => T,
  maxBytes = 2 * 1024 * 1024,
) {
  /** The file stays where it lives: `.amble/`, else a pre-rename `.lyre/`, else `.amble/` for a new one. */
  const locate = async (access: LearningProjectAccess) => {
    for (const directory of PROJECT_DATA_DIRECTORIES) {
      const found = await getExplorerFileVersion({
        root: access.root,
        relativePath: projectDataPath(directory, name),
      });
      await authorize(access);
      if (found.status !== "missing") {
        return { directory, version: found, relativePath: projectDataPath(directory, name) };
      }
    }
    return {
      directory: PROJECT_DATA_DIRECTORY,
      version: { status: "missing" as const },
      relativePath: projectDataPath(PROJECT_DATA_DIRECTORY, name),
    };
  };
  const load = async (access: LearningProjectAccess): Promise<LearningFile<T>> => {
    await authorize(access);
    const { version, relativePath } = await locate(access);
    if (version.status === "missing") return { data: empty(), revision: null };
    if (version.status !== "ready") throw new Error("AGENT_ENGINEERING_STORAGE_UNAVAILABLE");
    const file = await readExplorerFileBytes({ root: access.root, relativePath, maxBytes });
    await authorize(access);
    if (file.encoding !== "utf-8" || file.kind !== "text" || file.size > maxBytes || !file.revision)
      throw new Error("AGENT_ENGINEERING_STORAGE_UNAVAILABLE");
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(file.bytes);
      return {
        data: text === "" ? empty() : schema.parse(JSON.parse(text)),
        revision: file.revision,
      };
    } catch {
      throw new Error("AGENT_ENGINEERING_STORAGE_INVALID");
    }
  };
  return {
    load,
    async save(
      access: LearningProjectAccess,
      data: T,
      expectedRevision: string | null,
      beforeWrite?: () => Promise<void>,
    ) {
      await authorize(access, true);
      const content = JSON.stringify(schema.parse(data), null, 2) + "\n";
      if (Buffer.byteLength(content) > maxBytes) throw new Error("AGENT_ENGINEERING_STORAGE_LIMIT");
      const { directory: folder, relativePath } = await locate(access);
      const directory = await getExplorerFileVersion({ root: access.root, relativePath: folder });
      await authorize(access, true);
      if (directory.status === "missing") {
        const made = await createExplorerEntry({
          root: access.root,
          parentPath: ".",
          name: folder,
          kind: "directory",
          authorizeWrite: Object.assign(
            async () => {
              await authorize(access, true);
              return true;
            },
            { current: () => access.current() },
          ),
        });
        await authorize(access, true);
        if (made.status !== "ok") throw new Error("AGENT_ENGINEERING_STORAGE_CONFLICT");
      }
      const authorizeWrite = Object.assign(
        async () => {
          await authorize(access, true);
          await beforeWrite?.();
          await authorize(access, true);
          return true;
        },
        { current: () => access.current() },
      );
      const written = await importExplorerFile({
        root: access.root,
        relativePath,
        contentBase64: Buffer.from(content).toString("base64"),
        expectedRevision,
        authorizeWrite,
      });
      await authorize(access, true);
      if (written.status !== "imported")
        throw new Error(
          written.status === "conflict" || written.status === "exists"
            ? "AGENT_ENGINEERING_STORAGE_CONFLICT"
            : "AGENT_ENGINEERING_STORAGE_UNAVAILABLE",
        );
      return load(access);
    },
  };
}
