// Adapted from app/packages/app/src/features/documents/quote-and-ask/index.web.tsx
// and bb plugins/side-chat (MIT, Copyright (c) 2026 Michael Yong,
// https://github.com/get-bb/bb, commit feac1ee3f2bd688486932c96b30e91faefe5bd5f).
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { normalizeQuote } from "@/features/documents/quote-and-ask/seed";
import type { SideChatSelectionTarget } from "./selection-bar";

interface PendingSelection {
  key: string;
  quote: string;
  left: number;
  top: number;
}

const ROOT_STYLE: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  flex: 1,
  minHeight: 0,
  position: "relative",
};

function findMessageTextElement(node: Node | null): HTMLElement | null {
  const element = node instanceof HTMLElement ? node : (node?.parentElement ?? null);
  return element?.closest<HTMLElement>('[data-message-text="true"][data-side-chat-key]') ?? null;
}

export function SideChatSelectionSurface({
  enabled = true,
  resolveTarget,
  children,
}: {
  enabled?: boolean;
  resolveTarget?: (key: string) => SideChatSelectionTarget | undefined;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const rootRef = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState<PendingSelection | null>(null);
  const resolveTargetRef = useRef(resolveTarget);
  resolveTargetRef.current = resolveTarget;

  useEffect(() => {
    if (!enabled) {
      setPending(null);
      return;
    }
    const onSelectionChange = () => {
      const selection = document.getSelection();
      const container = rootRef.current;
      if (!selection || selection.isCollapsed || selection.rangeCount === 0 || !container) {
        setPending(null);
        return;
      }
      const range = selection.getRangeAt(0);
      if (!container.contains(range.commonAncestorContainer)) {
        setPending(null);
        return;
      }
      const messageEl = findMessageTextElement(range.commonAncestorContainer);
      const key = messageEl?.dataset.sideChatKey;
      if (!messageEl || !key || !resolveTargetRef.current?.(key)) {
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
      const barWidth = 180;
      setPending({
        key,
        quote,
        left: Math.max(0, Math.min(box.left - frame.left, Math.max(0, frame.width - barWidth))),
        top: Math.max(0, box.bottom - frame.top + 6),
      });
    };
    document.addEventListener("selectionchange", onSelectionChange);
    return () => document.removeEventListener("selectionchange", onSelectionChange);
  }, [enabled]);

  const keepSelection = useCallback(
    (event: { preventDefault(): void }) => event.preventDefault(),
    [],
  );

  const onPress = useCallback(() => {
    if (!pending) return;
    const target = resolveTargetRef.current?.(pending.key);
    if (!target) {
      setPending(null);
      return;
    }
    target.onSelect(pending.quote);
    setPending(null);
    document.getSelection()?.removeAllRanges();
  }, [pending]);

  return (
    <div ref={rootRef} style={ROOT_STYLE}>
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
            accessibilityLabel={t("sideChat.askAction")}
            testID="side-chat-selection-action"
          >
            {t("sideChat.askAction")}
          </Button>
        </View>
      ) : null}
    </div>
  );
}

const styles = StyleSheet.create((theme) => ({
  bar: {
    position: "absolute",
    zIndex: 9,
    padding: theme.spacing[1],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
    alignItems: "flex-start",
  },
}));
