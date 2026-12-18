import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { useIsCompactFormFactor } from "@/constants/layout";
import { CONNECTED_GROUPS, type ConnectedDetail, type ConnectedItem } from "./connected-model";

function ConnectedRow({ item, onManage }: { item: ConnectedItem; onManage: () => void }) {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const manage = t("serviceConnections.connected.manage");
  const detailText = (detail: ConnectedDetail): string => {
    if (detail.kind === "username") return detail.username;
    if (detail.kind === "slack") {
      return t("serviceConnections.connected.details.slack", { total: detail.channels });
    }
    return t(`serviceConnections.connected.details.${detail.kind}`);
  };
  const locked = item.detail.kind === "locked";
  const lockedTag = useMemo(
    () =>
      locked ? (
        <StatusBadge label={t("serviceConnections.connected.lockedTag")} variant="warning" />
      ) : undefined,
    [locked, t],
  );
  return (
    <SettingsRow
      label={item.name}
      hint={detailText(item.detail)}
      labelAccessory={lockedTag}
      testID={`service-connections-connected-item-${item.key}`}
    >
      <Button
        variant="outline"
        size={isCompact ? "md" : "sm"}
        onPress={onManage}
        accessibilityLabel={`${manage} ${item.name}`}
      >
        {manage}
      </Button>
    </SettingsRow>
  );
}

/** The Connected tab's rows for what has no app card. Each is managed under All connections. */
export function ConnectedList({
  items,
  onManage,
}: {
  items: readonly ConnectedItem[];
  onManage: () => void;
}) {
  const { t } = useTranslation();
  return CONNECTED_GROUPS.map((group) => {
    const rows = items.filter((item) => item.group === group);
    if (rows.length === 0) return null;
    return (
      <SettingsSection
        key={group}
        title={t(`serviceConnections.connected.groups.${group}`)}
        testID={`service-connections-connected-${group}`}
      >
        <SettingsCard>
          {rows.map((item) => (
            <ConnectedRow key={item.key} item={item} onManage={onManage} />
          ))}
        </SettingsCard>
      </SettingsSection>
    );
  });
}
