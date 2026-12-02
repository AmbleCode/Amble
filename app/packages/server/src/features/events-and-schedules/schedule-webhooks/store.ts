import { readFileSync, statSync } from "node:fs";
import { writePrivateFileAtomicSync } from "../../../server/private-files.js";
import { StateSchema, ScheduleWebhookError, type WebhookState } from "./contracts.js";

/** One canonical daemon owns this private store; no network payload chooses its path. */
export function createScheduleWebhookStore(filename: string) {
  const load = (): WebhookState => {
    try {
      if (statSync(filename).size > 2_097_152) throw new Error();
      return StateSchema.parse(JSON.parse(readFileSync(filename, "utf8")));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT")
        return { version: 1, bindings: [], receipts: [] };
      throw new ScheduleWebhookError(503, "SCHEDULE_WEBHOOK_STORAGE_UNAVAILABLE");
    }
  };
  return {
    load,
    save(state: WebhookState) {
      try {
        const body = JSON.stringify(StateSchema.parse(state));
        if (Buffer.byteLength(body) > 2_097_152) throw new Error();
        writePrivateFileAtomicSync(filename, body + "\n");
      } catch {
        throw new ScheduleWebhookError(503, "SCHEDULE_WEBHOOK_STORAGE_UNAVAILABLE");
      }
    },
  };
}
