// "Join a shared chat" as a dialog (a bottom sheet on a phone), built like the other Add computer
// modals. It holds the join form the removed Shared chat page used to hold, with the same checks and the
// same diagnostic codes. Opening it creates and connects nothing.
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { parseWorkspaceShareLink } from "@getpaseo/protocol/workspace-share";
import {
  AdaptiveModalSheet,
  AdaptiveTextInput,
  type SheetHeader,
} from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import type { SharedChatKey } from "@/i18n/resources/shared-chat";
import { joinSharedChat } from "./guest-controller";
import { guestPorts, savedChats } from "./guest-ports";
import { formatShareTime, shareErrorCode } from "./model";
import type { SavedSharedChat } from "./saved-chats";

export const JOIN_ERRORS: Record<string, SharedChatKey> = {
  WORKSPACE_SHARE_INVITATION_INVALID: "invalidInvitation",
  WORKSPACE_SHARE_DENIED: "invalidInvitation",
  WORKSPACE_SHARE_ENDED: "endedTitle",
  WORKSPACE_SHARE_EXPIRED: "expiredTitle",
  WORKSPACE_SHARE_GUESTS_FULL: "guestsFull",
  WORKSPACE_SHARE_UNAVAILABLE: "unreachable",
};

const FLEX_ONE_STYLE = { flex: 1 } as const;

/** The link's end time when the pasted text is a shared-chat link, else null. */
function parsedEnd(text: string): { valid: boolean; expiresAt: number | null } {
  if (!text.trim()) return { valid: false, expiresAt: null };
  try {
    return { valid: true, expiresAt: parseWorkspaceShareLink(text).expiresAt };
  } catch {
    return { valid: false, expiresAt: null };
  }
}

export interface JoinSharedChatModalProps {
  visible: boolean;
  /** A link already in hand, such as one pasted in the pairing box. */
  initialLink?: string;
  onClose: () => void;
  onCancel?: () => void;
  onJoined: (chat: SavedSharedChat) => void;
}

export function JoinSharedChatModal(props: JoinSharedChatModalProps) {
  // A fresh form each time it opens, so a closed modal never keeps a link or a name.
  return (
    <JoinSharedChatModalContent key={`${props.visible}:${props.initialLink ?? ""}`} {...props} />
  );
}

function JoinSharedChatModalContent({
  visible,
  initialLink = "",
  onClose,
  onCancel,
  onJoined,
}: JoinSharedChatModalProps) {
  const { t } = useTranslation();
  const [link, setLink] = useState(initialLink);
  const [name, setName] = useState("");
  const [joining, setJoining] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { valid, expiresAt } = parsedEnd(link);
  const showsInvalid = link.trim().length > 0 && !valid;

  const handleChangeLink = useCallback((next: string) => {
    setLink(next);
    setProblem(null);
  }, []);

  const handleClose = useCallback(() => {
    if (joining) return;
    onClose();
  }, [joining, onClose]);
  const handleCancel = useCallback(() => {
    if (joining) return;
    (onCancel ?? onClose)();
  }, [joining, onCancel, onClose]);

  const join = useCallback(async () => {
    if (joining || !valid) return;
    setJoining(true);
    setProblem(null);
    try {
      const saved = await joinSharedChat(guestPorts, savedChats, link, name);
      onJoined(saved);
    } catch (error) {
      // The link and name stay, so a person can try again or fix them.
      setProblem(shareErrorCode(error));
      setJoining(false);
    }
  }, [joining, valid, link, name, onJoined]);

  const header = useMemo<SheetHeader>(() => ({ title: t("sharedChat.joinOption") }), [t]);
  const errorKey = problem ? JOIN_ERRORS[problem] : undefined;

  return (
    <AdaptiveModalSheet
      header={header}
      visible={visible}
      onClose={handleClose}
      testID="shared-chat-join-modal"
    >
      <Text style={styles.helper}>{t("sharedChat.joinIntro")}</Text>

      <View style={styles.field}>
        <Text style={styles.label}>{t("sharedChat.joinPlaceholder")}</Text>
        <AdaptiveTextInput
          initialValue={initialLink}
          testID="shared-chat-join-input"
          nativeID="shared-chat-join-input"
          accessibilityLabel={t("sharedChat.joinPlaceholder")}
          onChangeText={handleChangeLink}
          style={styles.input}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          editable={!joining}
        />
        {showsInvalid ? (
          <Text style={styles.error} accessibilityRole="alert" testID="shared-chat-join-invalid">
            {t("sharedChat.invalidInvitation")}
          </Text>
        ) : null}
        {expiresAt ? (
          <Text style={styles.helper}>
            {t("sharedChat.openBefore", { time: formatShareTime(expiresAt) })}
          </Text>
        ) : null}
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>{t("sharedChat.yourName")}</Text>
        <AdaptiveTextInput
          testID="shared-chat-name-input"
          accessibilityLabel={t("sharedChat.yourName")}
          onChangeText={setName}
          maxLength={40}
          style={styles.input}
          editable={!joining}
        />
      </View>

      {problem ? (
        <Text style={styles.error} accessibilityRole="alert" testID="shared-chat-join-error">
          {errorKey ? t(`sharedChat.${errorKey}`) : t("sharedChat.guestFailed", { code: problem })}
        </Text>
      ) : null}

      <View style={styles.actions}>
        <Button
          style={FLEX_ONE_STYLE}
          variant="secondary"
          onPress={handleCancel}
          disabled={joining}
          testID="shared-chat-join-cancel"
          accessibilityRole="button"
          accessibilityLabel={t("sharedChat.cancel")}
        >
          {t("sharedChat.cancel")}
        </Button>
        <Button
          style={FLEX_ONE_STYLE}
          variant="default"
          onPress={join}
          disabled={joining || !valid}
          loading={joining}
          testID="shared-chat-join"
          accessibilityRole="button"
          accessibilityLabel={t("sharedChat.join")}
        >
          {joining ? t("sharedChat.joining") : t("sharedChat.join")}
        </Button>
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  helper: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
  field: { gap: theme.spacing[2] },
  label: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  input: {
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.lg,
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
    color: theme.colors.foreground,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.base },
  actions: { flexDirection: "row", gap: theme.spacing[3], marginTop: theme.spacing[2] },
}));
