import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { openSessionLinkViewer, type SessionLinkViewerClient } from "./link-viewer-model";

/** Public standalone snapshot. No host hooks, workspace routing, Markdown or attachments. */
export function SessionLinkViewer({
  id,
  secret,
  client,
}: {
  id: string;
  secret: string;
  client: SessionLinkViewerClient;
}) {
  const { t } = useTranslation();
  const [model] = useState(() => openSessionLinkViewer(client));
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const refresh = useCallback(() => model.load(id, secret), [model, id, secret]);
  useEffect(() => {
    void model.load(id, secret);
    return model.close;
  }, [model, id, secret]);
  return (
    <ScrollView contentContainerStyle={styles.page} testID="session-link-viewer">
      <View style={styles.content}>
        <Text style={styles.brand}>Amble</Text>
        <Text accessibilityRole="header" style={styles.heading}>
          {t("sessionLinks.viewerTitle", { defaultValue: "Shared conversation" })}
        </Text>
        <Text style={styles.note}>
          {t("sessionLinks.viewerScope", {
            defaultValue: "Read-only selected snapshot. No computer or project access is granted.",
          })}
        </Text>
        {state.phase === "idle" || state.phase === "loading" ? (
          <Text accessibilityLiveRegion="polite" style={styles.note}>
            {t("sessionLinks.loading", { defaultValue: "Loading conversation…" })}
          </Text>
        ) : null}
        {state.phase === "unavailable" ? (
          <View style={styles.stack} testID="session-link-unavailable">
            <Text style={styles.text}>
              {t("sessionLinks.unavailable", {
                defaultValue:
                  "This link is invalid, expired, revoked or unavailable. Ask the sender for a new link, or refresh to check the connection.",
              })}
            </Text>
            <Text style={styles.note}>{state.code}</Text>
            <Button variant="outline" onPress={refresh}>
              {t("sessionLinks.refreshViewer", { defaultValue: "Refresh conversation" })}
            </Button>
          </View>
        ) : null}
        {state.phase === "ready" ? (
          <View style={styles.stack} testID="session-link-snapshot">
            <Text selectable accessibilityRole="header" style={styles.heading}>
              {state.bundle.title}
            </Text>
            <Text style={styles.note}>
              {t("sessionLinks.expires", {
                defaultValue: "Expires {{time}}",
                time: new Date(state.expiresAt).toLocaleString(),
              })}
            </Text>
            {state.bundle.selection.partial ? (
              <Text style={styles.note}>
                {t("sessionLinks.partial", {
                  defaultValue:
                    "This is a partial conversation. Only the messages selected by the sender are included.",
                })}
              </Text>
            ) : null}
            {state.bundle.transcript.map((entry, index) => (
              // An immutable snapshot has neither editable identity nor reordering.
              // oxlint-disable-next-line react/no-array-index-key
              <View key={index} style={styles.entry}>
                <Text style={styles.speaker}>
                  {entry.kind === "user_message"
                    ? t("sessionLinks.user", { defaultValue: "User" })
                    : t("sessionLinks.assistant", { defaultValue: "Assistant" })}
                </Text>
                <Text selectable style={styles.text}>
                  {entry.text}
                </Text>
              </View>
            ))}
            <Button variant="outline" onPress={refresh}>
              {t("sessionLinks.refreshViewer", { defaultValue: "Refresh conversation" })}
            </Button>
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}
const styles = StyleSheet.create((theme) => ({
  page: {
    flexGrow: 1,
    padding: theme.spacing[6],
    backgroundColor: theme.colors.surface0,
    alignItems: "center",
  },
  content: { width: "100%", maxWidth: 800, gap: theme.spacing[4] },
  stack: { gap: theme.spacing[4] },
  brand: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.medium,
  },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  entry: {
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[4],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  speaker: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  text: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.content,
    lineHeight: theme.fontSize.content * 1.5,
  },
}));
