import type { RecoveredDatabaseNotice } from "@getpaseo/protocol/messages";
import { i18n } from "@/i18n/i18next";

export interface RecoveredDatabaseCallout {
  id: string;
  /** Stays dismissed on this device; a later recovery on the same host has a new `recoveredAt`. */
  dismissalKey: string;
  priority: number;
  title: string;
  description: string;
  testID: string;
}

/** The sidebar callout for a computer that replaced an unreadable database. */
export function buildRecoveredDatabaseCallout(
  serverId: string,
  notice: RecoveredDatabaseNotice,
): RecoveredDatabaseCallout {
  const key = `recovered-database:${serverId}:${notice.recoveredAt}`;
  const kept =
    notice.readable && notice.restored + notice.unreadable > 0
      ? i18n.t("recoveredDatabase.partial", {
          restored: notice.restored,
          unreadable: notice.unreadable,
        })
      : i18n.t("recoveredDatabase.nothing");
  return {
    id: key,
    dismissalKey: key,
    // Above the update and setup notes: data loss is the thing a person most needs to see.
    priority: 90,
    title: i18n.t("recoveredDatabase.title"),
    description: `${kept} ${i18n.t("recoveredDatabase.copy", { path: notice.quarantinedTo })}`,
    testID: "recovered-database-callout",
  };
}
