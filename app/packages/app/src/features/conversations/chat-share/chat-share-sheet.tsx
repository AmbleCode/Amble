import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { Switch } from "@/components/ui/switch";
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control";
import { useToast } from "@/contexts/toast-context";
import { useHostFeature } from "@/runtime/host-features";
import { settingsStyles } from "@/styles/settings";
import { CHAT_SHARE_DEFAULT_MINUTES, CHAT_SHARE_DURATIONS, chatSharePrompt } from "./model";
import { useChatShare } from "./use-chat-share";
import type { ChatShareSummary } from "@getpaseo/protocol/messages";

export interface ChatShareSheetProps {
  serverId: string;
  agentId: string;
  onClose: () => void;
}

type Minutes = (typeof CHAT_SHARE_DURATIONS)[number]["minutes"];

/**
 * Mounted only while open, so the one-time code is dropped from memory when it closes.
 * Opening it creates nothing: a code exists only after the explicit Create action.
 */
export function ChatShareSheet({ serverId, agentId, onClose }: ChatShareSheetProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const { state, create, revoke, ready } = useChatShare({ serverId, agentId });
  const [minutes, setMinutes] = useState<Minutes>(CHAT_SHARE_DEFAULT_MINUTES);
  // Off every time the sheet opens: uploading an encrypted copy is always a fresh choice.
  const hostedSupported = useHostFeature(serverId, "chatShareHosted");
  const [hosted, setHosted] = useState(false);
  const options: SegmentedControlOption<`${Minutes}`>[] = CHAT_SHARE_DURATIONS.map((item) => ({
    value: `${item.minutes}` as `${Minutes}`,
    label: t(item.labelKey),
    testID: `chat-share-duration-${item.minutes}`,
  }));
  const busy = state.pending !== null;
  const header = useMemo(() => ({ title: t("chatShare.title") }), [t]);
  const footer = useMemo(
    () => (
      <View style={styles.footer}>
        <Button variant="outline" onPress={onClose} testID="chat-share-done">
          {t("chatShare.done")}
        </Button>
      </View>
    ),
    [onClose, t],
  );

  const changeDuration = useCallback(
    (value: `${Minutes}`) => setMinutes(Number(value) as Minutes),
    [],
  );
  const createCode = useCallback(
    () => void create(minutes, hostedSupported && hosted),
    [create, hosted, hostedSupported, minutes],
  );
  const copyPrompt = useCallback(async () => {
    if (!state.code) return;
    try {
      await Clipboard.setStringAsync(chatSharePrompt(state.code));
      toast.copied(t("chatShare.copied"));
    } catch {
      toast.error(t("chatShare.failed"));
    }
  }, [state.code, t, toast]);

  return (
    <AdaptiveModalSheet
      visible
      onClose={onClose}
      header={header}
      desktopMaxWidth={520}
      testID="chat-share-sheet"
      footer={footer}
    >
      <View style={styles.content}>
        <Text style={styles.body}>{t("chatShare.intro")}</Text>
        <View style={styles.section}>
          <Text style={styles.label}>{t("chatShare.lasts")}</Text>
          <SegmentedControl
            options={options}
            value={`${minutes}`}
            onValueChange={changeDuration}
            style={styles.durationControl}
            testID="chat-share-duration"
          />
        </View>
        {hostedSupported && !state.code ? (
          <View style={[settingsStyles.card, styles.hostedCard]}>
            <View style={styles.hostedRow}>
              <Text style={styles.hostedTitle}>{t("chatShare.hostedLabel")}</Text>
              <Switch
                value={hosted}
                onValueChange={setHosted}
                disabled={busy}
                accessibilityLabel={t("chatShare.hostedLabel")}
                testID="chat-share-hosted"
              />
            </View>
            <Text style={styles.body}>{t("chatShare.hostedDetail")}</Text>
          </View>
        ) : null}
        {state.error ? (
          <Text style={styles.error} accessibilityRole="alert" testID="chat-share-error">
            {t(`chatShare.${state.error}`)}
          </Text>
        ) : null}
        {state.code ? (
          <View style={[settingsStyles.card, styles.codeCard]}>
            <Text style={styles.label}>{t("chatShare.codeLabel")}</Text>
            <Text selectable style={styles.code} testID="chat-share-code">
              {state.code}
            </Text>
            <Text style={styles.body}>{t("chatShare.how")}</Text>
            <Button onPress={copyPrompt} style={styles.fullWidth} testID="chat-share-copy">
              {t("chatShare.copyPrompt")}
            </Button>
          </View>
        ) : (
          <Button
            variant="default"
            disabled={busy || !ready}
            loading={state.pending === "create"}
            onPress={createCode}
            style={styles.fullWidth}
            testID="chat-share-create"
          >
            {state.pending === "create" ? t("chatShare.creating") : t("chatShare.create")}
          </Button>
        )}
        <View style={styles.activeSection}>
          <Text style={styles.label}>{t("chatShare.active")}</Text>
          {state.shares.length === 0 ? (
            <View style={[settingsStyles.card, styles.emptyState]}>
              <Text style={styles.body}>{t("chatShare.none")}</Text>
            </View>
          ) : (
            state.shares.map((share) => (
              <ShareRow key={share.id} share={share} disabled={busy} onRevoke={revoke} />
            ))
          )}
        </View>
      </View>
    </AdaptiveModalSheet>
  );
}

function ShareRow({
  share,
  disabled,
  onRevoke,
}: {
  share: ChatShareSummary;
  disabled: boolean;
  onRevoke: (id: string) => Promise<void>;
}) {
  const { t } = useTranslation();
  const stop = useCallback(() => void onRevoke(share.id), [onRevoke, share.id]);
  return (
    <View style={[settingsStyles.card, styles.row]} testID={`chat-share-row-${share.id}`}>
      <View style={styles.rowContent}>
        {share.hosted ? (
          <View style={styles.badge}>
            <StatusBadge label={t("chatShare.hostedBadge")} />
          </View>
        ) : null}
        <Text style={styles.body}>
          {t("chatShare.detail", {
            time: new Date(share.expiresAt).toLocaleTimeString([], {
              hour: "numeric",
              minute: "2-digit",
            }),
            reads: share.reads,
            max: share.maxReads,
          })}
        </Text>
      </View>
      <Button
        size="sm"
        variant="outline"
        disabled={disabled}
        onPress={stop}
        style={styles.rowAction}
      >
        {t("chatShare.revoke")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  content: { gap: theme.spacing[6] },
  section: { gap: theme.spacing[3] },
  fullWidth: { width: "100%" },
  durationControl: { width: "100%", flexWrap: "wrap", rowGap: theme.spacing[0.5] },
  footer: { flex: 1, flexDirection: "row", justifyContent: "flex-end" },
  body: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  label: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  codeCard: {
    backgroundColor: theme.colors.surface2,
    padding: theme.spacing[4],
    gap: theme.spacing[3],
  },
  code: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontFamily: theme.fontFamily.mono,
    lineHeight: theme.fontSize.lg * 1.5,
  },
  hostedCard: {
    padding: theme.spacing[4],
    gap: theme.spacing[2],
  },
  hostedRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  hostedTitle: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    lineHeight: theme.fontSize.base * 1.5,
  },
  activeSection: {
    gap: theme.spacing[3],
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing[6],
  },
  emptyState: { padding: theme.spacing[4], alignItems: "center" },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
    padding: theme.spacing[4],
  },
  rowContent: { flexGrow: 1, flexShrink: 1, flexBasis: "50%", gap: theme.spacing[2] },
  badge: { alignSelf: "flex-start", maxWidth: "100%" },
  rowAction: { marginLeft: "auto" },
}));
