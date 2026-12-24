// The floating live card window's whole renderer. It never connects to a host: main sends
// the card state and this window draws it and sends controls back. Adapted from Hermes
// Conduit (MIT, Copyright (c) 2026 Hermes Conduit): ios/Conduit/Cards/FloatingLiveCardOverlay.swift.
import { useEffect, useState, type CSSProperties, type ReactElement } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import Maximize2 from "lucide-react-native/icons/maximize-2";
import Minimize2 from "lucide-react-native/icons/minimize-2";
import Pause from "lucide-react-native/icons/pause";
import Play from "lucide-react-native/icons/play";
import RotateCcw from "lucide-react-native/icons/rotate-ccw";
import X from "lucide-react-native/icons/x";
import type { GenerativeResult } from "@getpaseo/protocol/bot-generative-results";
import { PressHighlight } from "@/components/ui/press-highlight";
import { getFloatingLiveCardBridge } from "./bridge";
import { liveCardDisplayTitle, liveCardPhase } from "./model";
import { readFloatingLiveCardOverlayState, type FloatingLiveCardOverlayState } from "./protocol";
import { useGenerativeText } from "../generative-results/frame";
import {
  BarChartCard,
  ChecklistCard,
  LineChartCard,
  MetricsCard,
  NoticeCard,
  PieChartCard,
  ProgressCard,
  QuoteCard,
  RecordCard,
  TableCard,
} from "../generative-results/cards";

const MutedPlayIcon = withUnistyles(Play, (theme) => ({ color: theme.colors.foregroundMuted }));
const MutedPauseIcon = withUnistyles(Pause, (theme) => ({ color: theme.colors.foregroundMuted }));
const MutedMinimizeIcon = withUnistyles(Minimize2, (theme) => ({
  color: theme.colors.foregroundMuted,
}));
const MutedMaximizeIcon = withUnistyles(Maximize2, (theme) => ({
  color: theme.colors.foregroundMuted,
}));
const MutedRestoreIcon = withUnistyles(RotateCcw, (theme) => ({
  color: theme.colors.foregroundMuted,
}));
const MutedCloseIcon = withUnistyles(X, (theme) => ({ color: theme.colors.foregroundMuted }));

function FloatingCardBody({ card }: { card: GenerativeResult }) {
  switch (card.component) {
    case "show_bar_chart":
      return <BarChartCard value={card.value} />;
    case "show_line_chart":
      return <LineChartCard value={card.value} />;
    case "show_pie_chart":
      return <PieChartCard value={card.value} />;
    case "show_progress":
      return <ProgressCard value={card.value} />;
    case "show_table":
      return <TableCard value={card.value} />;
    case "show_record":
      return <RecordCard value={card.value} />;
    case "show_metrics":
      return <MetricsCard value={card.value} />;
    case "show_checklist":
      return <ChecklistCard value={card.value} />;
    case "show_notice":
      return <NoticeCard value={card.value} />;
    case "show_quote":
      return <QuoteCard value={card.value} />;
    default:
      return null;
  }
}

// The header is the window's drag handle. Electron reads -webkit-app-region from the page.
const DRAG_STYLE = {
  flex: 1,
  alignSelf: "stretch",
  display: "flex",
  alignItems: "center",
  minWidth: 0,
  WebkitAppRegion: "drag",
} as unknown as CSSProperties;

const NO_DRAG_STYLE = { WebkitAppRegion: "no-drag" } as unknown as CSSProperties;

export function FloatingLiveCardOverlayRoot(): ReactElement | null {
  const bridge = getFloatingLiveCardBridge();
  const tx = useGenerativeText();
  const [state, setState] = useState<FloatingLiveCardOverlayState | null>(null);

  useEffect(() => {
    if (!bridge) return;
    const stop = bridge.onState((payload) => {
      const next = readFloatingLiveCardOverlayState(payload);
      if (next) setState(next);
    });
    bridge.sendControl({ type: "ready" });
    return stop;
  }, [bridge]);

  if (!state) {
    return <View style={styles.empty} testID="floating-live-card-empty" />;
  }

  const send = (control: { type: string; corner?: string }) => {
    bridge?.sendControl(control);
  };
  const phase = liveCardPhase(state.card);
  const dotStyle = state.paused
    ? styles.dotMuted
    : phase === "problem"
      ? styles.dotDanger
      : styles.dotSuccess;
  const title = liveCardDisplayTitle(state.card);

  return (
    <View style={styles.root} testID="floating-live-card">
      <View style={styles.header}>
        <div style={DRAG_STYLE}>
          <View style={[styles.dot, dotStyle]} />
          <Text numberOfLines={1} style={styles.title}>
            {title}
          </Text>
          {state.paused ? <Text style={styles.paused}>{tx("floatPaused")}</Text> : null}
        </div>
        <View style={styles.actions}>
          <div style={NO_DRAG_STYLE}>
            <PressHighlight
              accessibilityRole="button"
              accessibilityLabel={state.paused ? tx("floatResume") : tx("floatPause")}
              hitSlop={6}
              onPress={() => send({ type: "toggle-pause" })}
              style={styles.iconButton}
              testID="floating-live-card-pause"
            >
              {state.paused ? <MutedPlayIcon size={14} /> : <MutedPauseIcon size={14} />}
            </PressHighlight>
          </div>
          <div style={NO_DRAG_STYLE}>
            <PressHighlight
              accessibilityRole="button"
              accessibilityLabel={state.expanded ? tx("floatCollapse") : tx("floatExpand")}
              hitSlop={6}
              onPress={() => send({ type: "toggle-expand" })}
              style={styles.iconButton}
              testID="floating-live-card-expand"
            >
              {state.expanded ? <MutedMinimizeIcon size={14} /> : <MutedMaximizeIcon size={14} />}
            </PressHighlight>
          </div>
          <div style={NO_DRAG_STYLE}>
            <PressHighlight
              accessibilityRole="button"
              accessibilityLabel={tx("floatRestore")}
              hitSlop={6}
              onPress={() => send({ type: "restore" })}
              style={styles.iconButton}
              testID="floating-live-card-restore"
            >
              <MutedRestoreIcon size={13} />
            </PressHighlight>
          </div>
          <div style={NO_DRAG_STYLE}>
            <PressHighlight
              accessibilityRole="button"
              accessibilityLabel={tx("floatClose")}
              hitSlop={6}
              onPress={() => send({ type: "close" })}
              style={styles.iconButton}
              testID="floating-live-card-close"
            >
              <MutedCloseIcon size={15} />
            </PressHighlight>
          </div>
        </View>
      </View>
      <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
        <FloatingCardBody card={state.card} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  empty: {
    flex: 1,
    backgroundColor: theme.colors.surface1,
  },
  root: {
    flex: 1,
    backgroundColor: theme.colors.surface1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: theme.borderRadius.full,
    marginRight: theme.spacing[2],
  },
  dotMuted: {
    backgroundColor: theme.colors.foregroundMuted,
  },
  dotDanger: {
    backgroundColor: theme.colors.statusDanger,
  },
  dotSuccess: {
    backgroundColor: theme.colors.statusSuccess,
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: "600",
    flexShrink: 1,
  },
  paused: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    marginLeft: theme.spacing[2],
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  iconButton: {
    width: 26,
    height: 26,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    paddingHorizontal: theme.spacing[3],
    paddingBottom: theme.spacing[3],
  },
}));
