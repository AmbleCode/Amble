// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Modified by Amble: composer account-usage labels.
import type { TFunction } from "i18next";
import type { UsageProblem } from "@getpaseo/protocol/messages";
import { i18n } from "@/i18n/i18next";
import { formatAgo } from "./format";

// Messages for usage failures outside the UI. Rendered copy uses useTranslation.
export const usageCopy = {
  problem: (problem: UsageProblem, now: Date = new Date(), t: TFunction = i18n.t): string => {
    if (problem.kind === "no_quota") return problem.detail;
    const remedy = problem.refreshedBy
      ? t("providerUsage.runToRefresh", { command: problem.refreshedBy })
      : t("providerUsage.signInAgain");
    if (problem.kind === "rejected")
      return t("providerUsage.loginRejected", { status: problem.status, remedy });
    return t("providerUsage.loginExpired", {
      relativeTime: formatAgo(problem.expiresAt, now.getTime(), t),
      remedy,
    });
  },
  get clientUnavailable() {
    return i18n.t("providerUsage.clientUnavailable");
  },
  composerUsageUnavailable: "Selected account AI usage unavailable",
  composerAccountUsage: (source: string, window: string, percentage: number | null) =>
    percentage === null
      ? `${source} ${window} account AI usage unavailable`
      : `${source} ${window} account AI usage: ${Math.round(percentage)}% used`,
  trackInComposer: (label: string) => `Track ${label} in composer`,
  weeklyAccountUsage: (percentage: number | null) =>
    percentage === null
      ? "Weekly account AI usage unavailable"
      : `Weekly account AI usage: ${Math.round(percentage)}% used`,
} as const;
