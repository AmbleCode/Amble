import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useQuoteAndAsk } from "./use-quote-and-ask";
import { normalizeQuote } from "./seed";

interface Pending {
  quote: string;
  left: number;
  top: number;
}

/**
 * Shows a small Quote and ask action beside a passage selected in the rendered document. The action
 * reads the selection only to show itself; nothing leaves the device until it is pressed.
 */
export function QuoteAndAskSelection({
  serverId,
  workspaceId,
  path,
  children,
}: {
  serverId: string;
  workspaceId: string;
  path: string;
  children: ReactElement;
}) {
  const { t } = useTranslation();
  const root = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const { ask, busy, failure, clearFailure } = useQuoteAndAsk({ serverId, workspaceId, path });

  useEffect(() => {
    const onSelectionChange = () => {
      const selection = document.getSelection();
      const container = root.current;
      if (!selection || selection.isCollapsed || selection.rangeCount === 0 || !container) {
        setPending(null);
        return;
      }
      const range = selection.getRangeAt(0);
      if (!container.contains(range.commonAncestorContainer)) {
        setPending(null);
        return;
      }
      const quote = normalizeQuote(selection.toString());
      if (!quote) {
        setPending(null);
        return;
      }
      const box = range.getBoundingClientRect();
      const frame = container.getBoundingClientRect();
      setPending({
        quote,
        left: Math.max(0, Math.min(box.left - frame.left, frame.width - 240)),
        top: Math.max(0, box.bottom - frame.top + 6),
      });
      clearFailure();
    };
    document.addEventListener("selectionchange", onSelectionChange);
    return () => document.removeEventListener("selectionchange", onSelectionChange);
  }, [clearFailure]);

  const keepSelection = useCallback(
    (event: { preventDefault(): void }) => event.preventDefault(),
    [],
  );
  const onPress = useCallback(async () => {
    if (!pending) return;
    if (await ask(pending.quote)) {
      setPending(null);
      document.getSelection()?.removeAllRanges();
    }
  }, [ask, pending]);

  return (
    <div ref={root} style={ROOT_STYLE}>
      {children}
      {pending ? (
        <View
          style={[styles.bar, { left: pending.left, top: pending.top }]}
          // Pressing the action must not clear the selection it is about to send.
          onPointerDown={keepSelection}
          accessibilityRole="toolbar"
        >
          <Button
            size="sm"
            variant="secondary"
            onPress={onPress}
            disabled={busy}
            accessibilityLabel={t("documentTools.quoteAsk.actionLabel")}
            testID="quote-and-ask-action"
          >
            {busy ? t("documentTools.quoteAsk.busy") : t("documentTools.quoteAsk.action")}
          </Button>
          <Text style={styles.note} testID="quote-and-ask-note">
            {t("documentTools.quoteAsk.note")}
          </Text>
          {failure ? (
            <Text style={styles.error} accessibilityLiveRegion="polite">
              {t(`documentTools.quoteAsk.${failure}`)}
            </Text>
          ) : null}
        </View>
      ) : null}
    </div>
  );
}

const ROOT_STYLE = {
  display: "flex",
  flexDirection: "column",
  flex: 1,
  minHeight: 0,
  position: "relative",
} as const;

const styles = StyleSheet.create((theme) => ({
  bar: {
    position: "absolute",
    zIndex: 9,
    maxWidth: 280,
    gap: theme.spacing[2],
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
    alignItems: "flex-start",
  },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));
