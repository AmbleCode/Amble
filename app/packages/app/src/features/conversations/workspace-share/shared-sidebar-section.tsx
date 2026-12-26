// The sidebar's Shared group: one row for each shared chat this device is joined to. A row is
// there only while its share is live.
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, View } from "react-native";
import { useGlobalSearchParams, usePathname, useRouter } from "expo-router";
import MessagesSquare from "lucide-react-native/icons/messages-square";
import { StyleSheet } from "react-native-unistyles";
import { SidebarSectionHeader } from "@/components/sidebar/sidebar-section-header";
import { DensityIcon } from "@/components/ui/density-icon";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { useIsCompactFormFactor } from "@/constants/layout";
import { usePanelStore } from "@/stores/panel-store";
import { density } from "@/styles/density";
import type { LiveChat } from "./live-chats";
import { useLiveChats } from "./use-live-chats";

export function SharedSidebarSection() {
  const { t } = useTranslation();
  const { chats } = useLiveChats();
  const pathname = usePathname();
  const { chat } = useGlobalSearchParams<{ chat?: string }>();
  const compact = useIsCompactFormFactor();
  const [collapsed, setCollapsed] = useState(false);
  const toggle = useCallback(() => setCollapsed((value) => !value), []);
  if (chats.length === 0) return null;
  return (
    <View style={[styles.section, compact && styles.sectionCompact]} testID="sidebar-shared">
      <SidebarSectionHeader
        title={t("sharedChat.sidebarGroup")}
        collapsed={collapsed}
        onToggle={toggle}
        testID="sidebar-shared-header"
      />
      {collapsed ? null : (
        // Its own scroll, so many chats leave room for the workspaces below.
        <ScrollView style={styles.list}>
          {chats.map((entry) => (
            <SharedRow
              key={entry.shareId}
              chat={entry}
              selected={pathname === "/shared-chat" && chat === entry.shareId}
            />
          ))}
        </ScrollView>
      )}
    </View>
  );
}

function SharedRow({ chat, selected }: { chat: LiveChat; selected: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  const compact = useIsCompactFormFactor();
  const showMobileAgent = usePanelStore((state) => state.showMobileAgent);
  const { shareId, state } = chat;
  const open = useCallback(() => {
    if (compact) showMobileAgent();
    router.navigate({ pathname: "/shared-chat", params: { chat: shareId } });
  }, [compact, router, shareId, showMobileAgent]);
  let note = state.workspaceLabel;
  if (state.phase === "offline") note = t("sharedChat.statusOffline");
  else if (state.status === "working") note = t("sharedChat.statusWorking");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={open}
      style={[styles.row, selected && styles.selected]}
      testID={`sidebar-shared-chat-${shareId}`}
    >
      <DensityIcon icon={MessagesSquare} size="sm" color="foregroundMuted" />
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={1}>
          {state.title}
        </Text>
        <Text style={styles.note} numberOfLines={1}>
          {note}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: { paddingLeft: theme.spacing[2], paddingRight: theme.spacing[2] },
  sectionCompact: { paddingLeft: 0 },
  list: { flexGrow: 0, maxHeight: 220 },
  row: {
    minHeight: density.rowHeight,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderRadius: theme.borderRadius.lg,
  },
  selected: { backgroundColor: theme.colors.surfaceSidebarHover },
  text: { flex: 1, minWidth: 0 },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
