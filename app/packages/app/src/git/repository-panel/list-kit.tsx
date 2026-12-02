import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

export function RepositoryMessage({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={repositoryStyles.message}>
      <Text style={repositoryStyles.muted}>{message}</Text>
      {onRetry ? (
        <Button variant="outline" size="sm" onPress={onRetry}>
          {t("workspaceChrome.panels.repository.retry")}
        </Button>
      ) : null}
    </View>
  );
}

export function RepositoryListHeader({
  title,
  children,
}: {
  title?: string;
  children?: ReactNode;
}) {
  return (
    <View style={repositoryStyles.listHeader}>
      {title ? <Text style={repositoryStyles.title}>{title}</Text> : null}
      {children}
    </View>
  );
}

export const repositoryStyles = StyleSheet.create((theme) => ({
  container: { flex: 1, minHeight: 0, minWidth: 0 },
  listHeader: {
    flexShrink: 0,
    padding: theme.spacing[3],
    gap: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  controls: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2], flexWrap: "wrap" },
  action: { alignSelf: "flex-start" },
  actionMenu: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
  },
  title: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
  muted: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  message: { padding: theme.spacing[4], gap: theme.spacing[3], alignItems: "flex-start" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    minHeight: theme.spacing[12],
  },
  rowDetails: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  currentRow: { backgroundColor: theme.colors.surfaceSidebarHover },
  rowName: { fontSize: theme.fontSize.base, color: theme.colors.foreground },
  mono: {
    fontSize: theme.fontSize.sm,
    fontFamily: theme.fontFamily.mono,
    color: theme.colors.foregroundMuted,
  },
  // SearchField defaults to flex: 1 for horizontal filter rails. In this stacked
  // header, use its content height so native layout reserves space above the list.
  search: { flex: 0, maxWidth: "100%" },
  footer: { padding: theme.spacing[3] },
  commitMetadata: { paddingHorizontal: theme.spacing[8], paddingBottom: theme.spacing[2] },
}));
