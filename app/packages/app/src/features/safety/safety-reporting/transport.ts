import {
  SafetyReportResultSchema,
  type SafetyReportRequest,
} from "@getpaseo/protocol/safety-reporting";
import { getDesktopHost } from "@/desktop/host";
import { isSafetyReportingEnabled } from "./config";
export function createSafetyReportTransport() {
  let closed = false;
  return {
    close: () => {
      closed = true;
    },
    async request(input: SafetyReportRequest) {
      if (!isSafetyReportingEnabled()) throw new Error("SAFETY_REPORT_SETUP_REQUIRED");
      const bridge = getDesktopHost()?.safetyReporting;
      if (!bridge) throw new Error("SAFETY_REPORT_SETUP_REQUIRED");
      if (closed) throw new Error("SAFETY_REPORT_UNAVAILABLE");
      const result = SafetyReportResultSchema.parse(await bridge.request(input));
      if (closed) throw new Error("SAFETY_REPORT_UNAVAILABLE");
      return result;
    },
  };
}
