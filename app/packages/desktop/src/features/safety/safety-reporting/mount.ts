import { ipcMain } from "electron";
import { createSafetyReportTransport } from "../../../integrations/supabase/index.js";
import { createSafetyReportingController, type SafetyReportingDependencies } from "./controller.js";
import { isSafetyReportingEnabled } from "./config.js";
function safeFailure(error: unknown): never {
  const code = error instanceof Error ? error.message : "";
  throw new Error(
    [
      "ACCOUNT_AUTH_REQUIRED",
      "SAFETY_REPORT_SETUP_REQUIRED",
      "SAFETY_REPORT_INVALID",
      "SAFETY_REPORT_RATE_LIMITED",
      "SAFETY_REPORT_REVIEW_REQUIRED",
    ].includes(code)
      ? code
      : "SAFETY_REPORT_UNAVAILABLE",
  );
}
export function registerSafetyReportingIpc(
  options: Pick<SafetyReportingDependencies, "current" | "authorize"> & {
    trusted(event: unknown): boolean;
    config: { projectUrl: string; publishableKey: string } | null;
  },
) {
  let controller: ReturnType<typeof createSafetyReportingController> | null = null;
  try {
    if (options.config)
      controller = createSafetyReportingController({
        current: options.current,
        authorize: options.authorize,
        send: createSafetyReportTransport(options.config),
      });
  } catch {
    /* Invalid public config keeps only this receiver unavailable. */
  }
  ipcMain.handle("amble:safety-reporting:request", async (event, raw) => {
    if (!options.trusted(event)) throw new Error("ACCOUNT_AUTH_REQUIRED");
    if (!isSafetyReportingEnabled()) throw new Error("SAFETY_REPORT_SETUP_REQUIRED");
    if (!controller) throw new Error("SAFETY_REPORT_SETUP_REQUIRED");
    try {
      return await controller.request(raw);
    } catch (error) {
      safeFailure(error);
    }
  });
  return {
    close() {
      controller?.close();
      ipcMain.removeHandler("amble:safety-reporting:request");
    },
  };
}
