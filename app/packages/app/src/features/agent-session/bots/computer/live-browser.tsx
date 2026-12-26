import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { Image, Text, View, useWindowDimensions } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type {
  BotLiveBrowserResult,
  BotLiveFrame,
  BotLiveRecorded,
  BotTeachDraftSummary,
} from "@getpaseo/protocol/bot-live-browser";
import { Button } from "@/components/ui/button";
import { botsComputerPaneKeys } from "./computer-pane-keys";
import { createInputQueue } from "./live-input";
import { LiveSurface } from "./live-surface";
import { styles } from "../styles";
import {
  frameUnavailable,
  liveViewModel,
  nextFrameFailureCount,
  pollIntervalMs,
  reconnectDelayMs,
  type LiveViewAction,
  type LiveViewKind,
} from "./live-browser-model";

export type LiveInputEvent =
  | {
      type: "mouse";
      action: "move" | "down" | "up";
      x: number;
      y: number;
      button?: "left" | "middle" | "right";
    }
  | { type: "wheel"; x: number; y: number; deltaX: number; deltaY: number }
  | { type: "key"; action: "down" | "up"; key: string; code: string }
  | { type: "text"; text: string };

/** `frame` is null while capture is paused because a secret field has focus. */
export interface LiveFrameUpdate {
  frame: BotLiveFrame | null;
  paused: boolean;
}

/** Injected by the screen that owns the host connection; this view holds no credentials. */
export interface LiveBrowserPorts {
  state(): Promise<BotLiveBrowserResult>;
  screenshot(signal: AbortSignal): Promise<LiveFrameUpdate>;
  take(): Promise<void>;
  /** COMPAT(botLiveBrowserHelpCancel): the host can end a waiting request without take-over. */
  cancel?(): Promise<void>;
  release(): Promise<void>;
  acknowledgeRecovery(): Promise<void>;
  /** Resolves with the next frame while the person holds control; rejects when the stream ends. */
  nextFrame(signal: AbortSignal): Promise<LiveFrameUpdate>;
  ackFrame(frameId: number): void;
  sendInput(event: LiveInputEvent): Promise<void>;
  /** Teach-by-recording (ADR-0182). Present only when the host advertises `botTeachRecorder`. */
  recorder?: {
    start(): Promise<void>;
    /** Resolves with the redacted steps and, when the host keeps drafts, the new draft summary. */
    stop(): Promise<TeachRecorderStop>;
  };
}

/** COMPAT(botTeachDrafts, ADR-0162): `draft` is absent on a host that keeps no recorded lessons. */
export interface TeachRecorderStop {
  recorded: BotLiveRecorded;
  draft?: BotTeachDraftSummary;
}

const STATUS: Record<LiveViewKind, string> = {
  watching: "Watching",
  help: "Needs you",
  driving: "You are in control",
  recovery: "Check the page before the bot continues",
  interrupted: "Control ended",
};

const HOST_CODE = /^BOT_[A-Z_]+$/;

/** The host's diagnostic code carried by a rejected live-browser request, if any. */
export function liveErrorCode(error: unknown): string | null {
  return error instanceof Error && HOST_CODE.test(error.message) ? error.message : null;
}

type LiveBusyAction = "take" | "cancel" | "release" | "check";

/**
 * The one controller behind every live view (the transcript card and the Computer pane): control
 * state, frames, take/hand back and the stale-response guards live here so views never disagree.
 * `embedded` means the person works in the real browser tab, so no frame stream is opened.
 * `watchScreen: false` (the Terminal tab) reads only the control state: no screenshots are pulled.
 */
export function useLiveBrowser({
  ports,
  onscreen = true,
  focused = true,
  stateRefreshMs = 5000,
  embedded = false,
  watchScreen = true,
}: {
  ports: LiveBrowserPorts;
  onscreen?: boolean;
  focused?: boolean;
  stateRefreshMs?: number;
  embedded?: boolean;
  watchScreen?: boolean;
}) {
  const { t } = useTranslation();
  const [result, setResult] = useState<BotLiveBrowserResult | null>(null);
  const [frame, setFrame] = useState<BotLiveFrame | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [frameErrorCode, setFrameErrorCode] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [busyAction, setBusyAction] = useState<LiveBusyAction | null>(null);
  const [paused, setPaused] = useState(false);
  const [frameFailures, setFrameFailures] = useState(0);
  const state = result?.state ?? null;
  const model = useMemo(
    () =>
      result
        ? liveViewModel(result.state, result.heldByYou, result.interactive && !embedded)
        : null,
    [result, embedded],
  );
  const streaming = model?.streaming ?? false;
  const hasState = state !== null;
  const portsRef = useRef(ports);
  portsRef.current = ports;
  const busy = busyAction !== null;

  // Control state follows the host; a late response never overwrites a newer one.
  const stateSeq = useRef(0);
  const errorFromRead = useRef(false);
  const refreshState = useCallback(async () => {
    const seq = (stateSeq.current += 1);
    const source = portsRef.current;
    try {
      const next = await source.state();
      // A newer request, or another bot's ports, supersedes this response.
      if (seq === stateSeq.current && source === portsRef.current) {
        setResult(next);
        // A read that works again clears its own earlier failure, never a stream or action failure.
        if (errorFromRead.current) {
          errorFromRead.current = false;
          setError(null);
          setErrorCode(null);
        }
      }
    } catch (reason) {
      if (seq === stateSeq.current && source === portsRef.current) {
        errorFromRead.current = true;
        setError(t("Browser view is unavailable."));
        setErrorCode(liveErrorCode(reason));
      }
    }
  }, [t]);

  // The view can be reused for another bot or conversation: nothing carries over.
  useEffect(() => {
    stateSeq.current += 1;
    setResult(null);
    setFrame(null);
    setError(null);
    setErrorCode(null);
    setFrameErrorCode(null);
    setReconnecting(false);
    setFrameFailures(0);
  }, [ports]);

  useEffect(() => {
    void refreshState();
    const timer = setInterval(() => void refreshState(), stateRefreshMs);
    return () => clearInterval(timer);
  }, [refreshState, stateRefreshMs]);

  // Cheap polling while idle.
  useEffect(() => {
    const interval = pollIntervalMs({ streaming, onscreen, focused });
    if (!watchScreen || interval === null || !hasState) return;
    const controller = new AbortController();
    let cancelled = false;
    const tick = async () => {
      try {
        const next = await portsRef.current.screenshot(controller.signal);
        if (cancelled) return;
        setPaused(next.paused);
        setFrameErrorCode(null);
        if (next.frame) setFrame(next.frame);
        setFrameFailures((count) => nextFrameFailureCount(count, true));
      } catch (reason) {
        // The next tick retries; the last frame stays visible. Repeated failures with no frame
        // at all are shown instead of waiting forever. A host code is kept so the view can say
        // why (for example, the Bot is acting in a workspace this grant does not cover).
        if (!cancelled) {
          const code = liveErrorCode(reason);
          if (code) setFrameErrorCode(code);
          setFrameFailures((count) => nextFrameFailureCount(count, false));
        }
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), interval);
    return () => {
      cancelled = true;
      controller.abort();
      clearInterval(timer);
    };
  }, [streaming, onscreen, focused, hasState, watchScreen]);

  // Stream only while this person holds control; reconnect with backoff.
  useEffect(() => {
    if (!streaming) return;
    const controller = new AbortController();
    void (async () => {
      let attempt = 0;
      while (!controller.signal.aborted) {
        try {
          const next = await portsRef.current.nextFrame(controller.signal);
          attempt = 0;
          setReconnecting(false);
          setPaused(next.paused);
          if (next.frame) {
            setFrame(next.frame);
            portsRef.current.ackFrame(next.frame.frameId);
          }
        } catch {
          if (controller.signal.aborted) return;
          const delay = reconnectDelayMs(attempt);
          if (delay === null) {
            errorFromRead.current = false;
            setError(t("Live view disconnected. Hand back control and try again."));
            return;
          }
          setReconnecting(true);
          attempt += 1;
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      }
    })();
    return () => controller.abort();
  }, [streaming, t]);

  const run = useCallback(
    async (kind: LiveBusyAction, action: () => Promise<void>) => {
      if (busy) return;
      setBusyAction(kind);
      errorFromRead.current = false;
      setError(null);
      setErrorCode(null);
      try {
        await action();
      } catch (reason) {
        const code = liveErrorCode(reason);
        // Say why when the host did: no browser access is the usual reason Take control fails.
        setError(t(refusalKey(code)));
        setErrorCode(code);
      } finally {
        setBusyAction(null);
        void refreshState();
      }
    },
    [busy, refreshState, t],
  );

  const onTake = useCallback(() => void run("take", ports.take), [run, ports.take]);
  const onCancel = useCallback(() => {
    if (ports.cancel) void run("cancel", ports.cancel);
  }, [run, ports.cancel]);
  const onRelease = useCallback(() => void run("release", ports.release), [run, ports.release]);
  const onCheck = useCallback(
    () => void run("check", ports.acknowledgeRecovery),
    [run, ports.acknowledgeRecovery],
  );
  const send = useMemo(() => createInputQueue((event) => portsRef.current.sendInput(event)), []);
  return {
    result,
    model,
    frame,
    paused,
    unavailable: frameUnavailable(frameFailures, frame !== null),
    error,
    errorCode,
    frameErrorCode,
    reconnecting,
    busy,
    busyAction,
    onTake,
    onCancel,
    onRelease,
    onCheck,
    send,
    refresh: refreshState,
  };
}

/** Why the computer refused, when it said; otherwise only that nothing changed. */
function refusalKey(code: string | null): string {
  if (code === "BOT_LIVE_REVOKED") return botsComputerPaneKeys.detail.noGrant;
  if (code === "BOT_LIVE_TAKEOVER_OFF") return botsComputerPaneKeys.detail.takeoverOff;
  return "That did not work. Nothing changed.";
}

/** One view for the inline transcript card. */
// oxlint-disable-next-line complexity -- one live view: watching, help, driving, recovery, cancel and other-browser states.
export function BotsLiveBrowserView({
  ports,
  onscreen = true,
  focused = true,
  compact = false,
  stateRefreshMs = 5000,
  showReason = true,
}: {
  ports: LiveBrowserPorts;
  onscreen?: boolean;
  focused?: boolean;
  compact?: boolean;
  stateRefreshMs?: number;
  /** The transcript card prints the Bot's worded reason itself; the pane keeps it here. */
  showReason?: boolean;
}) {
  const { t } = useTranslation();
  const live = useLiveBrowser({ ports, onscreen, focused, stateRefreshMs });
  const { result, model, frame, paused, unavailable, error, reconnecting, busy, send } = live;
  const { onTake, onCancel, onRelease, onCheck } = live;
  const state = result?.state ?? null;
  if (!state || !model) {
    return (
      <View style={styles.section} testID="bot-live-browser">
        <Text style={styles.muted}>{error ?? t("Loading browser view")}</Text>
      </View>
    );
  }
  const reason = state.request?.status === "waiting" ? state.request.reason : "";
  const canCancel = !!ports.cancel && state.request?.status === "waiting";
  // The Bot switched to a browser in a workspace this grant does not cover. Showing the granted
  // tab would be a different page, so the view says what it cannot show and offers no take-over.
  const otherBrowser = (live.errorCode ?? live.frameErrorCode) === "BOT_LIVE_OTHER_WORKSPACE";
  // The computer refuses take-over from this device.
  const off = result?.takeoverOff === true;
  return (
    <View style={styles.section} testID="bot-live-browser">
      <View style={styles.between}>
        <Text style={styles.text} accessibilityRole="header">
          {t(otherBrowser ? "A different browser" : STATUS[model.kind])}
          {reconnecting ? ` · ${t("Reconnecting")}` : ""}
        </Text>
        <View style={styles.row}>
          {canCancel && (
            <Button variant="outline" disabled={busy} onPress={onCancel}>
              {t("Cancel request")}
            </Button>
          )}
          <LiveAction
            action={otherBrowser || (off && model.action === "take") ? null : model.action}
            busy={busy}
            onTake={onTake}
            onRelease={onRelease}
            onCheck={onCheck}
          />
        </View>
      </View>
      <LiveNotes result={result} reason={showReason ? reason : ""} />
      {off && (
        <Text style={styles.muted} testID="bot-live-browser-takeover-off">
          {t(botsComputerPaneKeys.detail.takeoverOff)}
        </Text>
      )}
      {otherBrowser && (
        <Text style={styles.muted} testID="bot-live-browser-other">
          {t("The Bot is using a browser this view cannot show.")}
        </Text>
      )}
      <LivePage
        frame={paused ? null : frame}
        paused={paused}
        unavailable={unavailable}
        inputEnabled={model.inputEnabled}
        compact={compact}
        send={send}
      />
      {!!error && !otherBrowser && (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      )}
    </View>
  );
}

function LiveNotes({ result, reason }: { result: BotLiveBrowserResult | null; reason: string }) {
  const { t } = useTranslation();
  if (!result) return null;
  return (
    <>
      {!!reason && <Text style={styles.muted}>{reason}</Text>}
      {result.state.holder === "human" && !result.heldByYou && (
        <Text style={styles.muted}>{t("Another device is in control.")}</Text>
      )}
      {result.heldByYou && !result.interactive && (
        <Text style={styles.muted}>
          {t("Work in the browser tab, then hand back. The bot is paused.")}
        </Text>
      )}
    </>
  );
}

function LiveAction({
  action,
  busy,
  onTake,
  onRelease,
  onCheck,
}: {
  action: LiveViewAction;
  busy: boolean;
  onTake(): void;
  onRelease(): void;
  onCheck(): void;
}) {
  const { t } = useTranslation();
  if (action === "take")
    return (
      <Button variant="default" disabled={busy} onPress={onTake}>
        {t("Take control")}
      </Button>
    );
  if (action === "release")
    return (
      <Button variant="default" disabled={busy} onPress={onRelease}>
        {t("Hand back")}
      </Button>
    );
  if (action === "check")
    return (
      <Button variant="default" disabled={busy} onPress={onCheck}>
        {t("I checked the page")}
      </Button>
    );
  return null;
}

export function LivePage({
  frame,
  paused,
  unavailable = false,
  inputEnabled,
  compact,
  send,
}: {
  frame: BotLiveFrame | null;
  paused: boolean;
  /** Screenshots keep failing and none has arrived: say so instead of waiting. */
  unavailable?: boolean;
  inputEnabled: boolean;
  compact: boolean;
  send(event: LiveInputEvent): void;
}) {
  const { t } = useTranslation();
  const { height: windowHeight } = useWindowDimensions();
  const imageSource = useMemo(
    () => ({ uri: frame ? `data:${frame.mimeType};base64,${frame.dataBase64}` : "" }),
    [frame],
  );
  // The page keeps the frame's own proportions and takes what height the window leaves it.
  const ratio = frame ? frame.width / frame.height : 16 / 10;
  const pageStyle = useMemo(
    () => [
      cardStyles.page,
      compact ? cardStyles.pageCompact : { maxHeight: Math.max(320, windowHeight - 260) },
      { aspectRatio: ratio },
    ],
    [compact, ratio, windowHeight],
  );
  let picture: ReactElement;
  if (paused)
    picture = (
      <View style={cardStyles.placeholder}>
        <Text style={styles.muted}>{t("Paused while a password or secret field is focused.")}</Text>
      </View>
    );
  else if (!frame)
    // The stage keeps a real height so the footer and the Bot chip never collapse onto it.
    picture = (
      <View style={cardStyles.placeholder} testID="bot-live-browser-placeholder">
        <Text style={styles.muted}>
          {unavailable ? t("Browser view is unavailable.") : t("Waiting for the first frame")}
        </Text>
      </View>
    );
  else
    picture = (
      <View style={pageStyle}>
        <Image
          accessibilityLabel={t("Browser screenshot")}
          source={imageSource}
          style={cardStyles.image}
          resizeMode="contain"
        />
      </View>
    );
  // Kept while the picture is withheld for a password field: the person has to type and leave it.
  return inputEnabled ? (
    <LiveSurface frame={paused ? null : frame} send={send}>
      {picture}
    </LiveSurface>
  ) : (
    picture
  );
}

const cardStyles = StyleSheet.create({
  page: { width: "100%", maxHeight: 560 },
  pageCompact: { maxHeight: 320 },
  placeholder: {
    width: "100%",
    minHeight: 160,
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  image: { width: "100%", height: "100%" },
});
