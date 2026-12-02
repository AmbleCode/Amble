import { readFileSync, writeFileSync, renameSync, mkdirSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { ResponsibilityError, type ResponsibilityState } from "./service.js";

/** Filename is supplied by daemon composition, never by a client or project source. */
export function createResponsibilityPersistence(filename: string) {
  return {
    load(): ResponsibilityState | null {
      let text: string;
      try {
        if (statSync(filename).size > 65536) throw new ResponsibilityError("storage_failed");
        text = readFileSync(filename, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw new ResponsibilityError("storage_failed");
      }
      if (Buffer.byteLength(text) > 65536) throw new ResponsibilityError("storage_failed");
      try {
        const value = JSON.parse(text) as ResponsibilityState;
        if (
          value.version !== 1 ||
          !/^[a-f0-9]{64}$/.test(value.binding) ||
          typeof value.enabled !== "boolean" ||
          !Array.isArray(value.proposals) ||
          value.proposals.length > 100
        )
          throw new Error();
        const ids = new Set<string>();
        for (const item of value.proposals) {
          if (
            !/^[a-f0-9]{64}$/.test(item.id) ||
            !/^[a-f0-9-]{36}$/.test(item.executionId) ||
            !Number.isSafeInteger(item.exitCode) ||
            item.exitCode === 0 ||
            !Number.isFinite(item.observedAt) ||
            !["review", "handed_off"].includes(item.state) ||
            ids.has(item.executionId)
          )
            throw new Error();
          ids.add(item.executionId);
        }
        return {
          version: 1,
          binding: value.binding,
          enabled: value.enabled,
          proposals: value.proposals.map((item) => ({
            id: item.id,
            executionId: item.executionId,
            exitCode: item.exitCode,
            observedAt: item.observedAt,
            state: item.state,
          })),
        };
      } catch {
        throw new ResponsibilityError("storage_failed");
      }
    },
    save(state: ResponsibilityState): void {
      mkdirSync(dirname(filename), { recursive: true });
      const temporary = `${filename}.${randomUUID()}.tmp`;
      writeFileSync(temporary, JSON.stringify(state), { mode: 0o600, flag: "wx" });
      renameSync(temporary, filename);
    },
  };
}
