import { i18n } from "@/i18n/i18next";
import { areInAppSubscriptionsEnabled } from "@/features/account-billing/subscriptions/availability/index";
import type { RemoteViewingDenial } from "./classify";

/** How to reach a computer off the local network without Amble's paid relay. */
export const SELF_HOSTED_REMOTE_DOCS_URL =
  "https://www.amblecode.com/docs/self-hosted-remote-access.html";

export interface RemoteViewingNoticeCopy {
  title: string;
  body: string;
  /** Set when the denial is "Free is local only": points at the own-connection guide. */
  selfConnectHref: string | null;
  /** Only the account that owns the allowance can fix it by upgrading. */
  canUpgradeHere: boolean;
}

/** "Nov 1 UTC": the Settings > Account usage rows name the reset the same way. */
export function formatResetDate(resetAt: string): string | null {
  const date = new Date(resetAt);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" })} UTC`;
}

/** One line for the desktop viewer: Free has no remote viewing off the local network. */
export function freeDesktopOffNetworkMessage(): string {
  return i18n.t(
    areInAppSubscriptionsEnabled()
      ? "remoteViewingAllowance.desktopOffNetwork"
      : "remoteViewingAllowance.desktopOffNetworkWithoutPurchases",
  );
}

/**
 * Words for a denial. A Free host (`localOnly`) names the plan, never a time pool, and says
 * the local network still works. Legacy denials from older hosts keep their pool wording.
 * The reset date is stated only when this account's own meter
 * supplied it, and "Upgrade to Pro" is offered only when this phone's account is the
 * one that owns the host's allowance. Never promises an automatic reset or refill.
 */
export function remoteViewingNoticeCopy(denial: RemoteViewingDenial): RemoteViewingNoticeCopy {
  const t = (key: string, options?: Record<string, string>) =>
    i18n.t(`remoteViewingAllowance.${key}`, options);
  if (denial.kind === "localOnly") {
    const purchases = areInAppSubscriptionsEnabled();
    return {
      title: t("localOnlyTitle"),
      body: t(purchases ? "localOnlyBody" : "localOnlyBodyWithoutPurchases"),
      selfConnectHref: SELF_HOSTED_REMOTE_DOCS_URL,
      // Only the account that owns the host's plan can change it from this phone.
      canUpgradeHere: purchases && denial.relation === "same",
    };
  }
  if (denial.kind === "hoursUsed") {
    // Only reached when the owner's own meter showed the plan's hours gone, so the reset date is real.
    const date = denial.resetAt ? formatResetDate(denial.resetAt) : null;
    return {
      title: t("hoursUsedTitle"),
      body: date ? t("hoursUsedBodyReset", { date }) : t("hoursUsedBody"),
      canUpgradeHere: false,
      selfConnectHref: null,
    };
  }
  if (!areInAppSubscriptionsEnabled()) {
    const date =
      denial.relation === "same" && denial.resetAt ? formatResetDate(denial.resetAt) : null;
    let body = t("exhaustedWithoutPurchases");
    if (denial.kind === "probable") body = t("unavailableWithoutPurchases");
    else if (date) body = t("exhaustedWithoutPurchasesReset", { date });
    return {
      title: t(denial.kind === "probable" ? "probableTitle" : "exhaustedTitle"),
      body,
      canUpgradeHere: false,
      selfConnectHref: null,
    };
  }
  if (denial.kind === "probable")
    return {
      title: t("probableTitle"),
      body: t("probableBody"),
      canUpgradeHere: false,
      selfConnectHref: null,
    };
  if (denial.relation !== "same")
    return {
      title: t("exhaustedTitle"),
      body: t("ownerBody"),
      canUpgradeHere: false,
      selfConnectHref: null,
    };
  const date = denial.resetAt ? formatResetDate(denial.resetAt) : null;
  return {
    title: t("exhaustedTitle"),
    body: date ? t("exhaustedBodyReset", { date }) : t("exhaustedBody"),
    canUpgradeHere: true,
    selfConnectHref: null,
  };
}
