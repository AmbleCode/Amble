import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { AgentAttachment } from "@getpaseo/protocol/messages";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { getAgentAttachmentPillContent } from "@/attachments/attachment-pill-content";
import { toReadableAttachment } from "./model";

/**
 * The sheet for a sent attachment that has no viewer of its own: what was attached, on phone and
 * desktop. Nothing is cut off or withheld.
 */
export function SentAttachmentSheet({
  attachment,
  onClose,
}: {
  attachment: AgentAttachment;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const content = getAgentAttachmentPillContent(attachment, t);
  const readable = useMemo(() => toReadableAttachment(attachment, t), [attachment, t]);
  const header = useMemo(
    () => ({ title: content.title, subtitle: content.subtitle }),
    [content.subtitle, content.title],
  );
  return (
    <AdaptiveModalSheet
      visible
      onClose={onClose}
      header={header}
      desktopMaxWidth={720}
      testID="attachment-reader-sheet"
    >
      <View style={styles.body}>
        {readable.cannotPreview ? (
          <View testID="attachment-reader-cannot-preview">
            <Text style={styles.notice}>{t("attachmentReader.cannotPreview")}</Text>
            <Text style={styles.muted}>{t("attachmentReader.cannotPreviewDetail")}</Text>
          </View>
        ) : null}
        {readable.sections.length === 0 ? (
          <Text style={styles.muted}>{t("attachmentReader.empty")}</Text>
        ) : null}
        {readable.sections.map((section) => (
          <View key={section.key} style={styles.section}>
            {section.heading ? <Text style={styles.heading}>{section.heading}</Text> : null}
            <Text selectable style={section.preformatted ? styles.preformatted : styles.text}>
              {section.text}
            </Text>
          </View>
        ))}
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: { gap: theme.spacing[3], paddingBottom: theme.spacing[4] },
  section: { gap: theme.spacing[1] },
  heading: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    fontWeight: "600",
  },
  text: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    lineHeight: 22,
  },
  preformatted: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    lineHeight: 20,
  },
  notice: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: "600",
  },
  muted: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
}));
