import type { TFunction } from "i18next";
import type { ServiceStatus } from "@/components/settings/service-row";

/** The actionable sentence shown on an overview; the detail keeps the original diagnostic. */
export function diagnosticSummary(message: string, fallback: string) {
  const text = message.replace(/\s*\([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\)\s*$/, "").trim();
  return !text || /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/.test(text) ? fallback : text;
}

/** While the computer is disconnected a loaded status is only the last one seen. */
export function lastKnownStatus(
  t: TFunction,
  status: ServiceStatus,
  connected: boolean,
): ServiceStatus {
  if (connected) return status;
  return { label: t("chatApps.lastKnown", { status: status.label }), variant: "muted" };
}

/** The badge of a feature the Owner turns on or off; nothing is claimed before it has loaded. */
export function toggleStatus(
  t: TFunction,
  input: { enabled: boolean | undefined; failed: boolean; connected: boolean },
): ServiceStatus | undefined {
  if (input.enabled === undefined) {
    if (!input.connected) return undefined;
    return input.failed
      ? { label: t("chatApps.couldNotLoad"), variant: "error" }
      : { label: t("chatApps.checking"), variant: "muted" };
  }
  const status: ServiceStatus = input.enabled
    ? { label: t("chatApps.on"), variant: "success" }
    : { label: t("chatApps.off"), variant: "muted" };
  return lastKnownStatus(t, status, input.connected);
}
