// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import {
  ApprovalPolicyError,
  ApprovalPolicySettingsSchema,
  MAX_POLICY_FILE_BYTES,
  MAX_STORE_PENDING,
  createDefaultApprovalSettings,
  type ApprovalPolicySettings,
  type ApprovalPolicyStore,
} from "./contracts.js";

/** One instance per host. Directory is host-private, outside project-controlled files. */
export function createApprovalPolicyStore(directory: string): ApprovalPolicyStore {
  const file = path.join(directory, "approval-policy.json");
  let tail: Promise<unknown> = Promise.resolve();
  let pending = 0;

  async function load(): Promise<ApprovalPolicySettings> {
    try {
      const info = await stat(file);
      if (!info.isFile() || info.size > MAX_POLICY_FILE_BYTES) {
        throw new ApprovalPolicyError("APPROVAL_POLICY_UNAVAILABLE");
      }
      const raw = await readFile(file, "utf8");
      if (Buffer.byteLength(raw, "utf8") > MAX_POLICY_FILE_BYTES) {
        throw new ApprovalPolicyError("APPROVAL_POLICY_UNAVAILABLE");
      }
      return ApprovalPolicySettingsSchema.parse(JSON.parse(raw));
    } catch (error) {
      if (error instanceof ApprovalPolicyError) throw error;
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return createDefaultApprovalSettings();
      }
      throw new ApprovalPolicyError("APPROVAL_POLICY_UNAVAILABLE");
    }
  }

  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    if (pending >= MAX_STORE_PENDING) {
      return Promise.reject(new ApprovalPolicyError("APPROVAL_POLICY_BUSY"));
    }
    pending++;
    const result = tail.then(operation);
    tail = result
      .catch(() => undefined)
      .finally(() => {
        pending--;
      });
    return result;
  }

  return {
    read() {
      return enqueue(load);
    },
    transact(update) {
      return enqueue(async () => {
        let temporary: string | undefined;
        try {
          const current = await load();
          const next = update(current);
          let checked: ApprovalPolicySettings;
          try {
            checked = ApprovalPolicySettingsSchema.parse(next.settings);
          } catch {
            throw new ApprovalPolicyError("APPROVAL_POLICY_INVALID");
          }
          const body = JSON.stringify(checked);
          if (Buffer.byteLength(body, "utf8") > MAX_POLICY_FILE_BYTES) {
            throw new ApprovalPolicyError("APPROVAL_POLICY_INVALID");
          }
          await mkdir(directory, { recursive: true, mode: 0o700 });
          temporary = path.join(directory, randomUUID() + ".tmp");
          await writeFile(temporary, body, { mode: 0o600, flag: "wx" });
          await rename(temporary, file);
          temporary = undefined;
          return next.result;
        } catch (error) {
          if (error instanceof ApprovalPolicyError) throw error;
          throw new ApprovalPolicyError("APPROVAL_POLICY_UNAVAILABLE");
        } finally {
          if (temporary) await unlink(temporary).catch(() => undefined);
        }
      });
    },
  };
}
