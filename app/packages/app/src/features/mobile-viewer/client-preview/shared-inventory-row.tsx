import { useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import AppWindow from "lucide-react-native/icons/app-window";
import Film from "lucide-react-native/icons/film";
import MessageSquare from "lucide-react-native/icons/message-square";
import Link2 from "lucide-react-native/icons/link-2";
import Users from "lucide-react-native/icons/users";
import { HeaderIconBadge } from "@/components/headers/header-icon-badge";
import { SettingsRow, SettingsRowMenu } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { mutedIconColorMapping } from "@/components/ui/icon-color";
import { ICON_SIZE, ICON_STROKE_WIDTH } from "@/styles/theme";

export type SharedKind = "chat" | "preview" | "video" | "appAccess" | "item" | "team";
const AppIcon = withUnistyles(AppWindow);
const icons = {
  chat: withUnistyles(MessageSquare),
  preview: AppIcon,
  video: withUnistyles(Film),
  appAccess: AppIcon,
  item: withUnistyles(Link2),
  team: withUnistyles(Users),
};

export interface SharedRowAction {
  label: string;
  run(): void;
  destructive?: boolean;
  testID?: string;
}

export function SharedInventoryRow({
  kind,
  title,
  metadata,
  open,
  actions = [],
  busy,
  testID,
}: {
  kind: SharedKind;
  title: string;
  metadata: readonly string[];
  open?: SharedRowAction;
  actions?: SharedRowAction[];
  busy?: boolean;
  testID?: string;
}) {
  const { t } = useTranslation();
  const Icon = icons[kind];
  const mark = useMemo(
    () => (
      <HeaderIconBadge>
        <Icon
          size={ICON_SIZE.lg}
          strokeWidth={ICON_STROKE_WIDTH}
          uniProps={mutedIconColorMapping}
        />
      </HeaderIconBadge>
    ),
    [Icon],
  );
  return (
    <SettingsRow
      label={title}
      hint={[t(`sharedInventory.kind.${kind}`), ...metadata].filter(Boolean).join(" · ")}
      leading={mark}
      testID={testID}
    >
      <View style={styles.actions}>
        {open ? (
          <Button
            variant="ghost"
            disabled={busy}
            accessibilityLabel={t("sharedInventory.openNamed", { title })}
            onPress={open.run}
            testID={open.testID}
          >
            {open.label}
          </Button>
        ) : null}
        {actions.length ? (
          <SettingsRowMenu label={t("sharedInventory.actionsNamed", { title })} disabled={busy}>
            {actions.map((action) => (
              <DropdownMenuItem
                key={action.label}
                onSelect={action.run}
                destructive={action.destructive}
                testID={action.testID}
              >
                {action.label}
              </DropdownMenuItem>
            ))}
          </SettingsRowMenu>
        ) : null}
      </View>
    </SettingsRow>
  );
}

export function SharedInventoryNotice({
  title,
  detail,
  action,
  loading,
  error,
  children,
}: {
  title: string;
  detail?: string;
  action?: SharedRowAction;
  loading?: boolean;
  error?: boolean;
  children?: ReactNode;
}) {
  const hasActions = Boolean(action || children);
  return (
    <View accessibilityRole={error ? "alert" : undefined} accessibilityLiveRegion="polite">
      <SettingsRow
        label={title}
        hint={detail}
        hintStatus={loading ? "busy" : undefined}
        layout={hasActions ? "stacked" : undefined}
      >
        {hasActions ? (
          <View style={styles.noticeActions}>
            {action ? (
              <Button variant="outline" onPress={action.run} testID={action.testID}>
                {action.label}
              </Button>
            ) : null}
            {children}
          </View>
        ) : null}
      </SettingsRow>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  actions: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  noticeActions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
}));
