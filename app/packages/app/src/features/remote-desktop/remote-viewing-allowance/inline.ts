import { i18n } from "@/i18n/i18next";
import { remoteViewingNoticeCopy } from "./copy";
import { openPlans } from "./open-plans";
import type { RemoteViewingDenialRequest } from "./facts";
import { useRemoteViewingDenial } from "./report";

export interface InlineAllowanceStatus {
  title: string;
  body: string;
  upgradeLabel: string;
  /** Present only when this device's account owns the exhausted allowance. */
  onUpgrade?: () => void;
}

/**
 * For surfaces that render a viewing failure in place (the Studio pane, the desktop
 * viewer). Null until the failure is shown to be the allowance, so the surface keeps its
 * own text for every other cause.
 */
export function useInlineAllowanceStatus(
  request: RemoteViewingDenialRequest | null,
): InlineAllowanceStatus | null {
  const denial = useRemoteViewingDenial(request);
  if (!denial) return null;
  const copy = remoteViewingNoticeCopy(denial);
  return {
    title: copy.title,
    body: copy.body,
    upgradeLabel: i18n.t("remoteViewingAllowance.upgrade"),
    ...(copy.canUpgradeHere ? { onUpgrade: openPlans } : {}),
  };
}
