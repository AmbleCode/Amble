import type { RestartRecoveryNotice } from "@getpaseo/protocol/messages";
import { i18n } from "@/i18n/i18next";

export interface RestartRecoveryCallout {
  id: string;
  dismissalKey: string;
  priority: number;
  title: string;
  description: string;
  testID: string;
}

function agentTitles(notice: RestartRecoveryNotice): string[] {
  return notice.agents
    .map((agent) => agent.title.trim())
    .filter(Boolean)
    .slice(0, 3);
}

/** The sidebar callout shown once after a host restarts while chats were still working. */
export function buildRestartRecoveryCallout(
  serverId: string,
  notice: RestartRecoveryNotice,
): RestartRecoveryCallout {
  const key = `restart-recovery:${serverId}:${notice.recoveredAt}`;
  const titles = agentTitles(notice);
  const named = titles.length ? i18n.t("restartRecovery.named", { titles: titles.join(", ") }) : "";
  const more = Math.max(0, notice.total - titles.length);
  const others = more > 0 ? i18n.t("restartRecovery.others", { more }) : "";
  return {
    id: key,
    dismissalKey: key,
    priority: 85,
    title: i18n.t("restartRecovery.title"),
    description: [
      i18n.t("restartRecovery.body", { chats: notice.total }),
      named,
      others,
      i18n.t("restartRecovery.preserved"),
    ]
      .filter(Boolean)
      .join(" "),
    testID: "restart-recovery-callout",
  };
}
