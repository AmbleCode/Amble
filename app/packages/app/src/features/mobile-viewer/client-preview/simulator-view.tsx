import { Buffer as importedBuffer } from "buffer";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  Image as ReactNativeImage,
  Text,
  View,
  PixelRatio,
  type LayoutChangeEvent,
  type GestureResponderEvent,
} from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { SimulatorVideo } from "./simulator-video";
import { liveVideoSupported, SimulatorLive } from "./simulator-live";
import { useTranslation } from "react-i18next";
import type { NativeSimulatorStreamControl } from "@getpaseo/client/native-preview";
import { FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useAppVisible } from "@/hooks/use-app-visible";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import Keyboard from "lucide-react-native/icons/keyboard";
import RotateCwSquare from "lucide-react-native/icons/rotate-cw-square";
import { getIsElectron, isWeb } from "@/constants/platform";
import { nativeTextRefusal } from "./native-input-dispatch";
import { attachNativeInputTarget, type NativeInputRefusal } from "./native-input-target";
import type { NativePreviewInput } from "@getpaseo/protocol/native-preview";
import {
  delayBeforeNextCapture,
  INTERACTION_ACTIVE_WINDOW_MS,
  nextUnchangedStreak,
} from "./frame-cadence";
import type { NativeSimulatorChannel } from "./simulator-channel";
import { usePreviewActivity } from "@/features/preview-lifecycle/preview-idle";
import { useStableEvent } from "@/hooks/use-stable-event";
import { simulatorRatingOutcome } from "./viewer-rating-outcome";
import { screenGeometry, screenShapeFor } from "./screen-shape";
import { areInAppSubscriptionsEnabled } from "@/features/account-billing/subscriptions/availability/index";
import { usePreviewRating } from "@/features/navigation/product-help/rating-prompt/index";

const MAX_INPUT_QUEUE = 8;
const HIDDEN_FRAME_POLL_MS = 250;
const RETRY_DELAYS_MS = [500, 1000, 2000] as const;
/** A session that was working gets longer to come back, on whichever route answers. */
const RECOVERY_DELAYS_MS = [500, 1000, 2000, 4000, 8000, 15000] as const;
/** How often a relayed or overlay viewer looks for a better route; it backs off each miss. */
const ROUTE_PROBE_MS = 30_000;
const ROUTE_PROBE_MAX_MS = 300_000;
const SAFE_DIAGNOSTICS = new Set([
  "PREVIEW_ACCESS_DENIED",
  "PREVIEW_CONNECTION_TIMEOUT",
  "PREVIEW_DISCONNECTED",
  "PREVIEW_CLIENT_FAILED",
  "PREVIEW_PAID_REQUIRED",
  "NATIVE_CHANNEL_BUSY",
  "NATIVE_INPUT_DENIED",
  "NATIVE_INPUT_INVALID",
  "NATIVE_TEXT_UNSUPPORTED",
  "NATIVE_TEXT_TOO_LONG",
  "NATIVE_TEXT_NO_FIELD",
  "NATIVE_FRAME_INVALID",
  "NATIVE_RESPONSE_INVALID",
  "NATIVE_SESSION_STALE",
]);

/**
 * `relayed` marks a session delivered through the hosted relay (paid remote
 * access). Direct and LAN sessions omit it and keep the active rate on changed
 * content, because they never spend the relay's request budget.
 */
export type SimulatorViewChannel = NativeSimulatorChannel & {
  relayed?: boolean;
  /** Already admitted to this exact native binding; its channel owns disposal. */
  videoStream?: MediaStream | null;
};

export interface SimulatorViewProps {
  connect(signal: AbortSignal): Promise<SimulatorViewChannel>;
  title?: string;
  /** The preview target's label, which names the device whose screen outline is drawn. */
  deviceLabel?: string;
  showStopControl?: boolean;
  showTitle?: boolean;
  /** Full-screen viewers fit the frame below their navigation and controls. */
  presentation?: "panel" | "fullscreen";
  renderToolbar?(controls: SimulatorViewControls): ReactNode;
  /** A bottom row under the frame, for the connection state and its retry action. */
  renderFooter?(state: SimulatorFooterState): ReactNode;
  onIdleSettingsChange?(
    settings: import("@getpaseo/protocol/preview-idle").PreviewIdleSettings,
  ): void;
}

/** What the footer needs to show the connection: no way to act on a host or grant. */
export interface SimulatorFooterState {
  /** Raw connection state of this viewer. */
  state: "connecting" | "connected" | "reconnecting" | "disconnected" | "failed" | "stopped";
  /** The state, or the host's diagnostic code when it gave one. */
  status: string;
  retry(): void;
}

/** Presentation actions never select a host, grant or another viewer. */
export interface SimulatorViewControls {
  status: string;
  canControl: boolean;
  connected: boolean;
  keyboardOpen: boolean;
  toggleKeyboard(): void;
  rotate(): void;
  /** Hardware buttons and the watch crown, on hosts that accept them. */
  press(input: NativeDeviceInput): void;
  retry(): void;
  snapshot(): string | null | Promise<string | null>;
}

export type NativeDeviceInput =
  | { kind: "button"; value: "home" | "action" }
  | { kind: "crown"; delta: number }
  | { kind: "fold"; value: "folded" | "open" };

type ViewStatus =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected"
  | "failed"
  | "stopped";
interface Point {
  x: number;
  y: number;
}
interface QueuedOperation {
  run: () => Promise<void>;
  /** Adjacent moves collapse to the latest point so a drag cannot fill the queue. */
  key?: "touch-move" | "text";
  /** Typed text still waiting, so later keys join it instead of filling the queue. */
  text?: string;
  /** Completing an already-started press is allowed after control or focus is lost. */
  release?: boolean;
}
interface ActiveTouch {
  last: Point;
  sent: Point;
}
function orientedViewport(
  viewport: { width: number; height: number } | null,
  orientation: "portrait" | "landscape",
): { width: number; height: number } {
  if (!viewport) return { width: 1, height: 1 };
  if (orientation === "portrait") return viewport;
  return { width: viewport.height, height: viewport.width };
}
function portraitViewport(viewport: { width: number; height: number }) {
  return viewport.width >= viewport.height
    ? { width: viewport.height, height: viewport.width }
    : { ...viewport };
}
/** An iPhone or iPad sends video in its panel's own shape, however the screen is turned. */
function sendsPanelVideo(deviceLabel: string | undefined): boolean {
  return /\b(?:iPhone|iPad)\b/u.test(deviceLabel ?? "");
}
// A turned screen is read after its rotation animation.
const ROTATION_SETTLE_MS = 800;
function moveInputKey(inputs: NativePreviewInput[]): "touch-move" | undefined {
  const first = inputs[0];
  return inputs.length === 1 && first?.kind === "touch" && first.action === "move"
    ? "touch-move"
    : undefined;
}
function queuedEntry(
  run: () => Promise<void>,
  key: QueuedOperation["key"],
  release: boolean,
): QueuedOperation {
  return {
    run,
    ...(key ? { key } : {}),
    ...(release ? { release: true as const } : {}),
  };
}

/** The waiting text with the new keys added, when both are text and still fit one request. */
function joinedText(waiting: string | undefined, inputs: NativePreviewInput[]): string | null {
  const first = inputs[0];
  if (waiting === undefined || inputs.length !== 1 || first?.kind !== "text") return null;
  const joined = waiting + first.text;
  return nativeTextRefusal(joined) ? null : joined;
}

/**
 * What to queue for these inputs: typed text joins the text still waiting, adjacent pointer moves
 * share a key, and `replaces` says whether this entry takes the last one's place.
 */
function plannedEntry(last: QueuedOperation | undefined, inputs: NativePreviewInput[]) {
  const first = inputs[0];
  if (first?.kind !== "text") {
    const key = moveInputKey(inputs);
    return {
      batch: inputs,
      key,
      text: undefined,
      replaces: key !== undefined && last?.key === key,
    };
  }
  const joined = joinedText(last?.text, inputs);
  const text = joined ?? first.text;
  const batch: NativePreviewInput[] = joined === null ? inputs : [{ kind: "text", text: joined }];
  return { batch, key: "text" as const, text, replaces: joined !== null };
}

/** The size a PNG frame declares, which is the shape the screen really has. */
function frameSizeOf(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.byteLength < 24 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47)
    return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  return width > 0 && height > 0 ? { width, height } : null;
}

function imageUri(bytes: Uint8Array): string {
  return `data:image/png;base64,${importedBuffer.from(bytes).toString("base64")}`;
}

function errorCode(error: unknown): string {
  return codeOf(error);
}
function codeOf(error: unknown): string {
  const code = error instanceof Error ? error.message : "";
  return SAFE_DIAGNOSTICS.has(code) ? code : "PREVIEW_CLIENT_FAILED";
}
function isTransient(error: unknown): boolean {
  const code = error instanceof Error ? error.message : "";
  return code === "PREVIEW_DISCONNECTED" || code === "PREVIEW_CONNECTION_TIMEOUT";
}

/** Inputs the host turned down while keeping the channel open. */
const KEPT_REFUSALS: Readonly<Record<string, string>> = {
  NATIVE_TEXT_UNSUPPORTED:
    "Nothing was typed. This Android preview can only type English letters, numbers and symbols.",
  NATIVE_TEXT_TOO_LONG: "Nothing was typed. Send that text in smaller parts.",
  NATIVE_TEXT_NO_FIELD: "Nothing was typed. Tap a text field in the app first.",
};

/**
 * The host refused the input itself rather than losing the stream. Say what
 * happened and keep the last frame: a refused character is not a broken
 * preview, and blanking the app would hide the only useful context left.
 */
function inputRefusalMessage(error: unknown): string | null {
  const code = error instanceof Error ? error.message : "";
  if (code in KEPT_REFUSALS) return KEPT_REFUSALS[code]!;
  if (code === "NATIVE_INPUT_INVALID")
    return "That input was not accepted. The preview stopped; reconnect to keep interacting.";
  if (code === "NATIVE_CHANNEL_BUSY") return "The preview was busy with another input. Try again.";
  return null;
}

/** Echo a key name only when it is an ordinary name, never raw event content. */
function safeKeyName(key: string): string {
  return /^[A-Za-z0-9 ]{1,24}$/u.test(key) ? key : "";
}

function inputRefusalNotice(refusal: NativeInputRefusal): string {
  if (refusal.reason === "text") {
    if (refusal.detail === "too-long")
      return "That text is longer than the preview can send to the app.";
    if (refusal.detail === "invalid")
      return "That text contains characters the preview cannot send.";
    return "There was no text to send to the app.";
  }
  const name = safeKeyName(refusal.key);
  return name
    ? `Amble cannot send the ${name} key to a native app. Use the app's own on-screen keyboard.`
    : "Amble cannot send that key to a native app. Use the app's own on-screen keyboard.";
}

function useSimulatorView({
  connect,
  title = "Simulator preview",
  deviceLabel,
  showStopControl = true,
  showTitle = true,
  presentation = "panel",
  renderToolbar,
  renderFooter,
  onIdleSettingsChange,
}: SimulatorViewProps) {
  const panelActive = useRetainedPanelActive();
  const previewActivity = useStableEvent(usePreviewActivity());
  const publishIdleSettings = useStableEvent(
    (settings: import("@getpaseo/protocol/preview-idle").PreviewIdleSettings) =>
      onIdleSettingsChange?.(settings),
  );
  const manuallyStopped = useRef(false);
  const [status, setStatus] = useState<ViewStatus>("connecting");
  const [diagnostic, setDiagnostic] = useState<string | null>(null);
  const [image, setImage] = useState<string | null>(null);
  const [video, setVideo] = useState<{ stream: MediaStream; generation: number } | null>(null);
  const videoReadyRef = useRef(false);
  const [text, setText] = useState("");
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [orientation, setOrientation] = useState<"portrait" | "landscape">("portrait");
  const [canControl, setCanControl] = useState(false);
  const [viewport, setViewport] = useState<{ width: number; height: number } | null>(null);
  const [shownSize, setShownSize] = useState<{ width: number; height: number } | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [idleNow, setIdleNow] = useState(Date.now());
  const [keepError, setKeepError] = useState(false);
  const autoRetryRef = useRef(0);
  const recoveringRef = useRef(false);
  const [route, setRoute] = useState<NativeSimulatorChannel["route"] | null>(null);
  const [live, setLive] = useState<NativeSimulatorStreamControl | null>(null);
  const liveSnapshotRef = useRef<(() => string | null | Promise<string | null>) | null>(null);
  usePreviewRating(simulatorRatingOutcome(status, Boolean(image || video)));
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [layout, setLayout] = useState({ width: 1, height: 1 });
  const [inputNotice, setInputNotice] = useState<string | null>(null);
  const channelRef = useRef<NativeSimulatorChannel | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const stoppedRef = useRef(false);
  const generationRef = useRef(0);
  const queueRef = useRef<QueuedOperation[]>([]);
  const wakeInputRef = useRef<(() => void) | null>(null);
  const activeRef = useRef(false);
  const touchRef = useRef<ActiveTouch | null>(null);
  const textInputRef = useRef<EditingTextInputHandle | null>(null);
  const textDraftRef = useRef(text);
  textDraftRef.current = text;
  const lastInteractionAtRef = useRef(Date.now());
  const appVisible = useAppVisible();
  const appVisibleRef = useRef(appVisible);
  appVisibleRef.current = appVisible;
  useLayoutEffect(() => {
    if (keyboardOpen && canControl && panelActive && appVisible) textInputRef.current?.focus();
    else textInputRef.current?.blur();
  }, [keyboardOpen, canControl, panelActive, appVisible]);
  const toggleKeyboard = useCallback(() => setKeyboardOpen((open) => !open), []);

  // The last frame wins over what rotation implies: a screen may not turn, or may be unfolded.
  const frameDimensions = shownSize ?? orientedViewport(viewport, orientation);
  const frameDimensionsRef = useRef(frameDimensions);
  frameDimensionsRef.current = frameDimensions;
  const imageSource = useMemo(() => (image ? { uri: image } : undefined), [image]);

  // The running target's own pixel grid, which is what a point maps onto. It is
  // not the displayed size, and it only exists once the channel reported one.
  const targetSizeRef = useRef<{ width: number; height: number } | null>(null);
  targetSizeRef.current = viewport ? frameDimensions : null;
  const viewportRef = useRef<View | null>(null);
  // React Native Web hands a View's ref the same node again on every render. State
  // ignores that, so the listeners and a drag in progress survive each new frame.
  const [viewportNode, setViewportNode] = useState<View | null>(null);

  const reportRefusal = useCallback((refusal: NativeInputRefusal) => {
    setInputNotice(inputRefusalNotice(refusal));
  }, []);

  /**
   * One live truth for every dispatch and refusal: a control grant, the panel
   * actually being shown, and a window the person can see. Input a hidden or
   * retained panel never receives is input nobody asked for.
   */
  const canInteract = useCallback(
    () => canControl && panelActive && appVisible,
    [appVisible, canControl, panelActive],
  );
  const canInteractRef = useRef(canInteract);
  canInteractRef.current = canInteract;

  const mapPoint = useCallback(
    (point: Point): Point | null => {
      const scale = Math.min(
        layout.width / frameDimensions.width,
        layout.height / frameDimensions.height,
      );
      const displayWidth = frameDimensions.width * scale;
      const displayHeight = frameDimensions.height * scale;
      const offsetX = (layout.width - displayWidth) / 2;
      const offsetY = (layout.height - displayHeight) / 2;
      if (
        point.x < offsetX ||
        point.y < offsetY ||
        point.x >= offsetX + displayWidth ||
        point.y >= offsetY + displayHeight
      )
        return null;
      return {
        x: Math.max(
          0,
          Math.min(frameDimensions.width - 1, Math.floor((point.x - offsetX) / scale)),
        ),
        y: Math.max(
          0,
          Math.min(frameDimensions.height - 1, Math.floor((point.y - offsetY) / scale)),
        ),
      };
    },
    [frameDimensions.height, frameDimensions.width, layout.height, layout.width],
  );

  const enqueue = useCallback(
    (operation: () => Promise<void>, release = false) => {
      if ((!release && stoppedRef.current) || queueRef.current.length >= MAX_INPUT_QUEUE) return;
      if (!release) {
        previewActivity();
        lastInteractionAtRef.current = Date.now();
      }
      queueRef.current.push({ run: operation, ...(release ? { release: true } : {}) });
      wakeInputRef.current?.();
    },
    [previewActivity],
  );

  /** Input operations share one FIFO; adjacent pointer moves replace their predecessor. */
  const enqueueNativeInputs = useCallback(
    (
      inputs: NativePreviewInput[],
      options?: { release?: boolean },
      boundGeneration = generationRef.current,
    ) => {
      if (inputs.length === 0) return;
      const generation = boundGeneration;
      const plan = plannedEntry(queueRef.current.at(-1), inputs);
      const operation = queuedEntry(
        async () => {
          for (const input of plan.batch) {
            const channel = channelRef.current;
            // A revoked grant or a replaced connection ends the sequence; the
            // remaining inputs must not land on a different session.
            if (!channel || generation !== generationRef.current) return;
            await channel.input(input);
          }
        },
        plan.key,
        options?.release === true,
      );
      operation.text = plan.text;
      const queue = queueRef.current;
      const lastIndex = queue.length - 1;
      if (options?.release === true) {
        // A cleanup release must not be blocked by a full queue or a stopped viewer.
        if (plan.replaces) queue[lastIndex] = operation;
        else queue.push(operation);
        wakeInputRef.current?.();
        return;
      }
      if (stoppedRef.current) return;
      if (plan.replaces) queue[lastIndex] = operation;
      else if (queue.length < MAX_INPUT_QUEUE) queue.push(operation);
      else return;
      previewActivity();
      lastInteractionAtRef.current = Date.now();
      wakeInputRef.current?.();
    },
    [previewActivity],
  );

  const releaseTouch = useCallback(
    (options?: { release?: boolean }) => {
      const active = touchRef.current;
      touchRef.current = null;
      if (!active) return;
      const inputs: NativePreviewInput[] = [];
      if (active.last.x !== active.sent.x || active.last.y !== active.sent.y)
        inputs.push({ kind: "touch", action: "move", pointerId: 0, ...active.last });
      inputs.push({ kind: "touch", action: "up", pointerId: 0, ...active.last });
      enqueueNativeInputs(inputs, options);
    },
    [enqueueNativeInputs],
  );

  /**
   * Desktop mouse and keyboard input arrive as DOM events on the frame, which
   * a React Native responder cannot express: a drag, a wheel notch, a hardware
   * key. Phone input keeps the responder path and streams the same touch
   * down/move/up actions for pointer cleanup and host completion.
   */
  const attachViewport = useCallback((node: View | null) => {
    viewportRef.current = node;
    setViewportNode(node);
  }, []);
  useEffect(() => {
    if (!isWeb || !viewportNode || status !== "connected") return;
    const element = viewportNode as unknown as HTMLElement;
    if (typeof element.addEventListener !== "function") return;
    const generation = generationRef.current;
    return attachNativeInputTarget({
      element,
      canInteract: () => canInteractRef.current(),
      frameSize: () => targetSizeRef.current,
      dispatch: (inputs, options) => {
        if (options?.release !== true) setInputNotice(null);
        enqueueNativeInputs(inputs, options, generation);
      },
      refuse: reportRefusal,
    });
  }, [viewportNode, enqueueNativeInputs, reportRefusal, status]);

  useEffect(() => {
    if (!panelActive || manuallyStopped.current) return;
    const generation = ++generationRef.current;
    const abort = new AbortController();
    abortRef.current = abort;
    stoppedRef.current = false;
    setStatus("connecting");
    setDiagnostic(null);
    setKeepError(false);
    setInputNotice(null);
    setImage(null);
    setVideo(null);
    setLive(null);
    setRoute(null);
    videoReadyRef.current = false;
    setOrientation("portrait");
    setViewport(null);
    setShownSize(null);
    frameDimensionsRef.current = { width: 1, height: 1 };
    touchRef.current = null;
    setCanControl(false);
    queueRef.current = [];
    let alive = true;
    let offVideo = () => {};

    const scheduleRetry = () => {
      const delays = recoveringRef.current ? RECOVERY_DELAYS_MS : RETRY_DELAYS_MS;
      const delay = delays[autoRetryRef.current];
      if (delay === undefined) return false;
      autoRetryRef.current++;
      const attempt = () => {
        retryTimerRef.current = null;
        if (!alive) return;
        // A hidden viewer waits; reopening would capture frames nobody sees.
        if (!appVisibleRef.current) retryTimerRef.current = setTimeout(attempt, 1000);
        else setRetryKey((value) => value + 1);
      };
      retryTimerRef.current = setTimeout(attempt, delay);
      return true;
    };

    const run = async () => {
      try {
        const channel = await connect(abort.signal);
        if (!alive || abort.signal.aborted || generation !== generationRef.current) {
          channel.close();
          return;
        }
        channelRef.current = channel;
        setRoute(channel.route ?? null);
        setLive(channel.stream && liveVideoSupported() ? channel.stream : null);
        if (channel.videoStream) setVideo({ stream: channel.videoStream, generation });
        offVideo =
          channel.onVideoStream?.((stream) => {
            if (!alive || abort.signal.aborted || generation !== generationRef.current) return;
            videoReadyRef.current = false;
            setVideo(stream ? { stream, generation } : null);
          }) ?? (() => {});
        const relayed = channel.relayed === true;
        const initialOrientation =
          channel.viewport.width >= channel.viewport.height ? "landscape" : "portrait";
        const baseViewport = portraitViewport(channel.viewport);
        setViewport(baseViewport);
        setOrientation(initialOrientation);
        frameDimensionsRef.current = { ...channel.viewport };
        setCanControl(channel.binding.grant === "control");
        autoRetryRef.current = 0;
        recoveringRef.current = false;
        lastInteractionAtRef.current = Date.now();
        setStatus("connected");
        const isCurrent = () =>
          alive && generation === generationRef.current && !abort.signal.aborted;
        const fail = (error: unknown, nextStatus: ViewStatus = "disconnected") => {
          if (!isCurrent()) return;
          setDiagnostic(errorCode(error));
          setImage(null);
          setVideo(null);
          videoReadyRef.current = false;
          queueRef.current = [];
          stoppedRef.current = true;
          touchRef.current = null;
          setCanControl(false);
          channelRef.current = null;
          setLive(null);
          channel.close();
          abort.abort();
          // A dropped path is reopened through full admission, on whichever route answers.
          if (nextStatus === "disconnected" && isTransient(error)) {
            recoveringRef.current = true;
            autoRetryRef.current = 0;
            setStatus("reconnecting");
            scheduleRetry();
          } else setStatus(nextStatus);
        };
        const runQueuedOperation = async (queued: QueuedOperation) => {
          if (!isCurrent() || (queued.release !== true && !canInteractRef.current())) return;
          activeRef.current = true;
          try {
            await queued.run();
            if (!isCurrent()) return;
          } catch (error) {
            const refusal = inputRefusalMessage(error);
            if (refusal === null) {
              fail(error);
              return;
            }
            if (codeOf(error) === "NATIVE_CHANNEL_BUSY" || codeOf(error) in KEPT_REFUSALS) {
              // A busy channel or refused text is not a broken stream: keep it and the frame.
              setInputNotice(refusal);
              return;
            }
            // A refused input ends the channel, but the last frame and the
            // retry that recovers it are still the useful context.
            setInputNotice(refusal);
            setDiagnostic(errorCode(error));
            queueRef.current = [];
            stoppedRef.current = true;
            touchRef.current = null;
            setCanControl(false);
            channelRef.current = null;
            channel.close();
            abort.abort();
            setStatus("disconnected");
          } finally {
            activeRef.current = false;
          }
        };
        const waitForDelay = async (delayMs: number): Promise<void> => {
          // New input must not wait for the idle frame backoff. Keep it on the
          // same serialized channel loop, waking only the delay between frames.
          if (queueRef.current.length > 0) return;
          let timer: ReturnType<typeof setTimeout> | undefined;
          let onAbort: (() => void) | undefined;
          let onInput: (() => void) | undefined;
          try {
            await Promise.race([
              new Promise<void>((resolve) => {
                timer = setTimeout(resolve, delayMs);
              }),
              new Promise<void>((resolve) => {
                onAbort = () => resolve();
                abort.signal.addEventListener("abort", onAbort, { once: true });
              }),
              new Promise<void>((resolve) => {
                onInput = () => resolve();
                wakeInputRef.current = onInput;
              }),
            ]);
          } finally {
            if (timer !== undefined) clearTimeout(timer);
            if (onAbort) abort.signal.removeEventListener("abort", onAbort);
            if (wakeInputRef.current === onInput) wakeInputRef.current = null;
          }
        };
        let previousFrame: Uint8Array | null = null;
        let unchangedStreak = 0;
        const captureFrame = async (): Promise<boolean> => {
          activeRef.current = true;
          try {
            const bytes = await channel.capture({ ...frameDimensionsRef.current });
            if (!isCurrent()) return false;
            setImage(imageUri(bytes));
            const size = frameSizeOf(bytes);
            const asked = frameDimensionsRef.current;
            if (size && (size.width !== asked.width || size.height !== asked.height)) {
              frameDimensionsRef.current = size;
              setShownSize(size);
            }
            unchangedStreak = nextUnchangedStreak({
              previousFrame,
              nextFrame: bytes,
              unchangedStreak,
              interacting: Date.now() - lastInteractionAtRef.current < INTERACTION_ACTIVE_WINDOW_MS,
            });
            previousFrame = bytes;
            return true;
          } catch (error) {
            fail(error);
            return false;
          } finally {
            activeRef.current = false;
          }
        };
        const pollFrames = async () => {
          while (!abort.signal.aborted && !stoppedRef.current) {
            if (queueRef.current.length > 0) {
              const operation = queueRef.current.shift();
              if (operation) await runQueuedOperation(operation);
              continue;
            }
            // A hidden viewer captures nothing: the frame would spend relay
            // messages the user cannot see.
            if (!appVisibleRef.current) {
              await waitForDelay(HIDDEN_FRAME_POLL_MS);
              continue;
            }
            if (videoReadyRef.current) {
              // Input retains its existing ordered owner even while media arrives
              // independently. PNG capture resumes if this media track is lost.
              await waitForDelay(16);
              continue;
            }
            const captureStartedAt = Date.now();
            if (!(await captureFrame())) break;
            await waitForDelay(
              delayBeforeNextCapture({
                interacting:
                  Date.now() - lastInteractionAtRef.current < INTERACTION_ACTIVE_WINDOW_MS,
                unchangedStreak,
                relayed,
                captureMs: Date.now() - captureStartedAt,
              }),
            );
          }
        };
        await pollFrames();
      } catch (error) {
        if (alive && generation === generationRef.current && !abort.signal.aborted) {
          queueRef.current = [];
          setImage(null);
          // While recovering a working session, the desktop bridge reports an unreachable
          // host the same way as a refusal, so both are retried a bounded number of times.
          if (recoveringRef.current || isTransient(error)) {
            setStatus("reconnecting");
            if (scheduleRetry()) return;
            recoveringRef.current = false;
          }
          setDiagnostic(errorCode(error));
          setStatus("failed");
        }
      }
    };
    void run();

    return () => {
      alive = false;
      offVideo();
      abort.abort();
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
      channelRef.current?.close();
      channelRef.current = null;
      queueRef.current = [];
      touchRef.current = null;
      setImage(null);
      setVideo(null);
      videoReadyRef.current = false;
      setViewport(null);
      setCanControl(false);
    };
  }, [connect, retryKey, panelActive]);

  // Prefer LAN, then the overlay, then the relay: move up as soon as a better one answers.
  const routeProbeDelay = useRef(ROUTE_PROBE_MS);
  useEffect(() => {
    if (route === "lan" || route === "local") routeProbeDelay.current = ROUTE_PROBE_MS;
    if (status !== "connected" || !panelActive || !appVisible) return;
    if (route !== "relay" && route !== "overlay") return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const probe = async () => {
      const channel = channelRef.current;
      const quiet = !touchRef.current && queueRef.current.length === 0;
      const better = quiet ? await channel?.probeRoute?.().catch(() => false) : false;
      if (!active || channelRef.current !== channel) return;
      // Backing off also covers a probe that answers while a full open still cannot.
      routeProbeDelay.current = Math.min(ROUTE_PROBE_MAX_MS, routeProbeDelay.current * 2);
      if (better) {
        recoveringRef.current = true;
        autoRetryRef.current = 0;
        setRetryKey((value) => value + 1);
      } else timer = setTimeout(probe, routeProbeDelay.current);
    };
    timer = setTimeout(probe, routeProbeDelay.current);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [status, route, panelActive, appVisible, retryKey]);

  const liveShown = useCallback(
    (picture: { width: number; height: number }) => {
      videoReadyRef.current = true;
      // Its shape says nothing about which way the screen is turned.
      if (sendsPanelVideo(deviceLabel)) return;
      // Input is mapped on the device's own pixel grid; video may be scaled down.
      const next = picture.width > picture.height ? "landscape" : "portrait";
      const shown = frameDimensionsRef.current;
      if (!viewport || shown.width > shown.height === (next === "landscape")) return;
      const size = orientedViewport(viewport, next);
      frameDimensionsRef.current = size;
      setShownSize(size);
      setOrientation(next);
    },
    [deviceLabel, viewport],
  );
  const liveStopped = useCallback(() => {
    videoReadyRef.current = false;
    wakeInputRef.current?.();
  }, []);

  const stop = useCallback(() => {
    manuallyStopped.current = true;
    stoppedRef.current = true;
    abortRef.current?.abort();
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    retryTimerRef.current = null;
    channelRef.current?.close();
    channelRef.current = null;
    queueRef.current = [];
    touchRef.current = null;
    setImage(null);
    setVideo(null);
    videoReadyRef.current = false;
    setViewport(null);
    setCanControl(false);
    setInputNotice(null);
    setStatus("stopped");
  }, []);

  const retry = useCallback(() => {
    manuallyStopped.current = false;
    recoveringRef.current = false;
    autoRetryRef.current = 0;
    stoppedRef.current = false;
    setStatus("connecting");
    abortRef.current?.abort();
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    retryTimerRef.current = null;
    setImage(null);
    // Changing the generation is enough to make the next explicit retry safe; the
    // effect is intentionally keyed to the caller's connection and dimensions.
    setDiagnostic(null);
    setInputNotice(null);
    setRetryKey((value) => value + 1);
  }, []);

  const submitText = useCallback(() => {
    const value = text;
    if (!value || !channelRef.current || !canControl) return;
    const generation = generationRef.current;
    setInputNotice(null);
    enqueue(async () => {
      const channel = channelRef.current;
      if (!channel) return;
      await channel.input({ kind: "text", text: value });
      if (generation === generationRef.current && textDraftRef.current === value) {
        setText("");
        textInputRef.current?.reset();
      }
    });
  }, [canControl, enqueue, text]);

  const rememberTouchStart = useCallback(
    (event: GestureResponderEvent) => {
      // A new press never leaves the previous native touch held.
      releaseTouch({ release: true });
      if (!canControl || !canInteractRef.current()) return;
      const down = mapPoint({
        x: event.nativeEvent.locationX,
        y: event.nativeEvent.locationY,
      });
      if (!down) return;
      setInputNotice(null);
      touchRef.current = { last: down, sent: down };
      enqueueNativeInputs([{ kind: "touch", action: "down", pointerId: 0, ...down }]);
    },
    [canControl, enqueueNativeInputs, mapPoint, releaseTouch],
  );
  const wantsResponder = useCallback(() => canControl, [canControl]);
  const clearTouch = useCallback(
    (_event?: unknown) => {
      releaseTouch({ release: true });
    },
    [releaseTouch],
  );

  const moveTouch = useCallback(
    (event: GestureResponderEvent) => {
      const active = touchRef.current;
      if (!active || !canControl) return;
      const point = mapPoint({
        x: event.nativeEvent.locationX,
        y: event.nativeEvent.locationY,
      });
      if (!point) return;
      active.last = point;
      if (point.x === active.sent.x && point.y === active.sent.y) return;
      active.sent = point;
      enqueueNativeInputs([{ kind: "touch", action: "move", pointerId: 0, ...point }]);
    },
    [canControl, enqueueNativeInputs, mapPoint],
  );

  const sendTouch = useCallback(
    (event: GestureResponderEvent) => {
      const active = touchRef.current;
      if (!active) return;
      // The release point completes the gesture even after leaving the frame.
      const point = mapPoint({
        x: event.nativeEvent.locationX,
        y: event.nativeEvent.locationY,
      });
      if (point) active.last = point;
      releaseTouch();
    },
    [mapPoint, releaseTouch],
  );

  const changeOrientation = useCallback(() => {
    if (!channelRef.current || !canControl) return;
    const next = orientation === "portrait" ? "landscape" : "portrait";
    const generation = generationRef.current;
    // Orientation changes the point grid; finish a held press on the old grid first.
    releaseTouch();
    enqueue(async () => {
      const channel = channelRef.current;
      if (!channel) return;
      await channel.input({ kind: "orientation", value: next });
      if (abortRef.current?.signal.aborted || generation !== generationRef.current) return;
      let size = orientedViewport(viewport, next);
      let shown: "portrait" | "landscape" = next;
      if (videoReadyRef.current && sendsPanelVideo(deviceLabel)) {
        // An app may stay upright, and panel video cannot say: one screenshot does.
        await new Promise((resolve) => setTimeout(resolve, ROTATION_SETTLE_MS));
        const actual = frameSizeOf(await channel.capture({ ...size }));
        if (abortRef.current?.signal.aborted || generation !== generationRef.current) return;
        if (actual) {
          size = actual;
          shown = actual.width > actual.height ? "landscape" : "portrait";
        }
      }
      frameDimensionsRef.current = size;
      setShownSize(shown === next ? null : size);
      setOrientation(shown);
    });
  }, [canControl, deviceLabel, enqueue, orientation, releaseTouch, viewport]);

  const pressDevice = useCallback(
    (input: NativeDeviceInput) => {
      if (!canControl) return;
      // The other screen has its own point grid; finish a held press on this one first.
      if (input.kind === "fold") releaseTouch();
      enqueue(async () => {
        await channelRef.current?.input(input);
        if (input.kind !== "fold") return;
        // The unfolded screen starts out wide. The next frame says its real size.
        setShownSize(frameDimensionsRef.current);
        setOrientation(input.value === "open" ? "landscape" : "portrait");
      });
    },
    [canControl, enqueue, releaseTouch],
  );

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    setLayout({
      width: Math.max(1, event.nativeEvent.layout.width),
      height: Math.max(1, event.nativeEvent.layout.height),
    });
  }, []);

  useEffect(() => {
    if (!panelActive || !appVisible || status !== "connected") return;
    let active = true;
    let busy = false;
    const timer = setInterval(() => {
      if (!active || (typeof document !== "undefined" && document.visibilityState === "hidden"))
        return;
      setIdleNow(Date.now());
      const channel = channelRef.current;
      if (busy || !channel?.idleStatus) return;
      busy = true;
      void channel
        .idleStatus()
        .then((policy) => {
          if (
            active &&
            channelRef.current === channel &&
            (typeof document === "undefined" || document.visibilityState !== "hidden")
          )
            publishIdleSettings(policy.idleSettings);
          return undefined;
        })
        .catch((error: unknown) => {
          if (
            !active ||
            channelRef.current !== channel ||
            (error instanceof Error && error.message === "NATIVE_CHANNEL_BUSY")
          )
            return undefined;
          channel.close();
          setDiagnostic(errorCode(error));
          setStatus("disconnected");
          return undefined;
        })
        .finally(() => {
          busy = false;
        });
    }, 1000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [status, panelActive, appVisible, publishIdleSettings]);
  const idleDeadlineAt = channelRef.current?.idleDeadlineAt;
  const idleSeconds = idleDeadlineAt
    ? Math.max(0, Math.ceil((idleDeadlineAt - idleNow) / 1000))
    : null;
  const keepRunning = useCallback(async () => {
    const channel = channelRef.current;
    if (!channel?.keepRunning) return;
    try {
      await channel.keepRunning();
      if (channelRef.current === channel) {
        setKeepError(false);
        setIdleNow(Date.now());
      }
    } catch {
      if (channelRef.current === channel) setKeepError(true);
    }
  }, []);

  return {
    title,
    presentation,
    renderToolbar,
    renderFooter,
    diagnostic,
    status,
    canControl,
    keyboardOpen,
    toggleKeyboard,
    changeOrientation,
    pressDevice,
    retry,
    abortRef,
    image,
    showTitle,
    idleSeconds,
    channelRef,
    keepRunning,
    keepError,
    textInputRef,
    text,
    setText,
    submitText,
    showStopControl,
    stop,
    inputNotice,
    attachViewport,
    onLayout,
    wantsResponder,
    rememberTouchStart,
    moveTouch,
    sendTouch,
    clearTouch,
    video,
    generationRef,
    stoppedRef,
    videoReadyRef,
    setVideo,
    imageSource,
    deviceLabel,
    layout,
    frameDimensions,
    route,
    live,
    liveShown,
    liveStopped,
    liveSnapshotRef,
    liveActive: panelActive && appVisible && status === "connected",
  };
}

type SimulatorViewModel = ReturnType<typeof useSimulatorView>;

export function SimulatorView(props: SimulatorViewProps) {
  const model = useSimulatorView(props);
  return <SimulatorViewSurface model={model} />;
}

function SimulatorViewSurface({ model }: { model: SimulatorViewModel }) {
  const {
    title,
    presentation,
    renderToolbar,
    renderFooter,
    diagnostic,
    status,
    canControl,
    keyboardOpen,
    retry,
    textInputRef,
    text,
    setText,
    submitText,
    inputNotice,
    attachViewport,
    onLayout,
    wantsResponder,
    rememberTouchStart,
    moveTouch,
    sendTouch,
    clearTouch,
  } = model;
  return (
    <View
      style={[styles.root, presentation === "fullscreen" && styles.fillViewport]}
      accessibilityLabel={title}
      testID="simulator-view"
    >
      <SimulatorHeader model={model} />
      <SimulatorIdleWarning model={model} />
      {/* The desktop types straight into the preview; a touch screen needs a field. */}
      <View style={[styles.controls, !keyboardOpen && styles.hidden]}>
        <FormTextInput
          ref={textInputRef}
          accessibilityLabel="Simulator text input"
          placeholder="Tap a field in the app, then type here"
          initialValue={text}
          editable={canControl}
          onChangeText={setText}
          onSubmitEditing={submitText}
          returnKeyType="send"
          maxLength={4096}
          blurOnSubmit={false}
          style={styles.input}
        />
        <SimulatorActionHint label="Send text to the app's focused field">
          <Button
            accessibilityLabel="Send text"
            onPress={submitText}
            disabled={!canControl || !text}
            size="sm"
            variant="ghost"
          >
            Send
          </Button>
        </SimulatorActionHint>
      </View>
      {!renderToolbar ? <SimulatorControls model={model} /> : null}
      {inputNotice ? (
        <View style={styles.controls}>
          <Text accessibilityRole="alert" testID="simulator-input-notice" style={styles.notice}>
            {inputNotice}
          </Text>
        </View>
      ) : null}
      <View
        ref={attachViewport}
        style={[
          styles.viewport,
          (renderToolbar || presentation === "fullscreen") && styles.fillViewport,
        ]}
        onLayout={onLayout}
        onStartShouldSetResponder={isWeb ? undefined : wantsResponder}
        onResponderGrant={isWeb ? undefined : rememberTouchStart}
        onResponderMove={isWeb ? undefined : moveTouch}
        onResponderRelease={isWeb ? undefined : sendTouch}
        onResponderTerminate={isWeb ? undefined : clearTouch}
        accessible
        accessibilityLabel={`${title} interactive viewport`}
        accessibilityHint={
          isWeb && canControl
            ? "Click, drag or scroll to interact. Type to enter text in the focused field."
            : undefined
        }
        tabIndex={viewportTabIndex(canControl)}
        testID="simulator-viewport"
      >
        <SimulatorFrameMedia model={model} />
        <SimulatorRoute route={model.route} status={status} />
      </View>
      {renderFooter ? renderFooter({ state: status, status: diagnostic ?? status, retry }) : null}
    </View>
  );
}

function SimulatorControls({ model }: { model: SimulatorViewModel }) {
  const {
    status,
    canControl,
    keyboardOpen,
    toggleKeyboard,
    changeOrientation,
    retry,
    showStopControl,
    stop,
  } = model;
  return (
    <View style={styles.controls}>
      {getIsElectron() ? null : (
        <SimulatorActionHint label={keyboardOpen ? "Hide keyboard" : "Show keyboard"}>
          <Button
            accessibilityLabel={keyboardOpen ? "Hide keyboard" : "Show keyboard"}
            onPress={toggleKeyboard}
            disabled={!canControl}
            leftIcon={Keyboard}
            size="sm"
            variant="ghost"
          >
            Keyboard
          </Button>
        </SimulatorActionHint>
      )}
      <SimulatorActionHint label="Rotate device between portrait and landscape">
        <Button
          accessibilityLabel="Change orientation"
          onPress={changeOrientation}
          disabled={!canControl}
          size="sm"
          variant="ghost"
          leftIcon={RotateCwSquare}
        >
          Rotate
        </Button>
      </SimulatorActionHint>
      {status === "failed" || status === "disconnected" ? (
        <SimulatorActionHint label="Reconnect to the running app">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry simulator preview"
            onPress={retry}
            style={styles.button}
          >
            <Text style={styles.buttonText}>Retry</Text>
          </Pressable>
        </SimulatorActionHint>
      ) : null}
      {showStopControl ? (
        <SimulatorActionHint label="Disconnect this viewer">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Stop simulator preview"
            onPress={stop}
            style={styles.button}
          >
            <Text style={styles.buttonText}>Stop</Text>
          </Pressable>
        </SimulatorActionHint>
      ) : null}
    </View>
  );
}

function SimulatorHeader({ model }: { model: SimulatorViewModel }) {
  const {
    title,
    presentation,
    renderToolbar,
    diagnostic,
    status,
    canControl,
    keyboardOpen,
    toggleKeyboard,
    changeOrientation,
    pressDevice,
    retry,
    abortRef,
    image,
    showTitle,
    liveSnapshotRef,
  } = model;
  const snapshot = useCallback(
    () =>
      status === "connected" && !abortRef.current?.signal.aborted
        ? (liveSnapshotRef.current?.() ?? image)
        : null,
    [status, abortRef, image, liveSnapshotRef],
  );
  return renderToolbar ? (
    renderToolbar({
      status: diagnostic ?? status,
      canControl,
      connected: status === "connected",
      keyboardOpen,
      toggleKeyboard,
      rotate: changeOrientation,
      press: pressDevice,
      retry,
      snapshot,
    })
  ) : (
    <View style={styles.header}>
      {showTitle ? (
        <Text
          accessibilityRole="header"
          style={[styles.title, presentation === "fullscreen" && styles.fullscreenTitle]}
        >
          {title}
        </Text>
      ) : null}
      <Text accessibilityLiveRegion="polite" testID="simulator-status" style={styles.status}>
        {diagnostic ?? status}
      </Text>
    </View>
  );
}

function SimulatorIdleWarning({ model }: { model: SimulatorViewModel }) {
  const { status, idleSeconds, channelRef, keepRunning, keepError } = model;
  if (status !== "connected" || idleSeconds === null || idleSeconds > 30) return null;
  return (
    <View style={styles.controls}>
      <Text accessibilityLiveRegion="polite" style={styles.status}>
        {idleSeconds > 0
          ? `App stops in ${idleSeconds}s without interaction.`
          : "Idle deadline reached. Keep running if the app is still open."}
      </Text>
      {channelRef.current?.keepRunning ? (
        <SimulatorActionHint label="Extend the app's idle deadline">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Keep native app running"
            onPress={keepRunning}
            style={styles.button}
          >
            <Text style={styles.buttonText}>Keep running</Text>
          </Pressable>
        </SimulatorActionHint>
      ) : null}
      {keepError ? (
        <Text accessibilityRole="alert" style={styles.status}>
          Could not keep the app running.
        </Text>
      ) : null}
    </View>
  );
}

function viewportTabIndex(canControl: boolean) {
  if (!isWeb) return undefined;
  return canControl ? 0 : -1;
}

/** Which way the picture is travelling, in the words the device list already uses. */
function SimulatorRoute({
  route,
  status,
}: {
  route: NativeSimulatorChannel["route"] | null;
  status: ViewStatus;
}) {
  const { t } = useTranslation();
  if (!route || status !== "connected") return null;
  const label = {
    local: t("devices.transport.local"),
    lan: t("devices.transport.direct"),
    overlay: t("devices.transport.tailscale"),
    relay: t("devices.transport.relay"),
  }[route];
  return (
    <View pointerEvents="none" style={styles.route}>
      <Text testID="simulator-route" style={styles.routeText}>
        {label}
      </Text>
    </View>
  );
}

function SimulatorLiveLayer({ model }: { model: SimulatorViewModel }) {
  const { live, layout, liveActive, liveShown, liveStopped, liveSnapshotRef } = model;
  if (!live) return null;
  return (
    <SimulatorLive
      stream={live}
      active={liveActive}
      turned={
        sendsPanelVideo(model.deviceLabel) &&
        model.frameDimensions.width > model.frameDimensions.height
      }
      maxDimension={Math.max(240, Math.max(layout.width, layout.height) * PixelRatio.get())}
      onPicture={liveShown}
      onStopped={liveStopped}
      snapshotRef={liveSnapshotRef}
    />
  );
}

function SimulatorFrameMedia({ model }: { model: SimulatorViewModel }) {
  const { deviceLabel, layout, frameDimensions, image, video } = model;
  const media = (
    <>
      <SimulatorFramePicture model={model} />
      <SimulatorLiveLayer model={model} />
    </>
  );
  const shape = screenShapeFor(deviceLabel);
  if (!shape || !(image || video)) return media;
  const { screen, cutout } = screenGeometry(shape, layout, frameDimensions);
  return (
    <View
      style={[
        styles.screen,
        { width: screen.width, height: screen.height, borderRadius: screen.radius },
      ]}
      testID="simulator-screen"
    >
      {media}
      {cutout ? (
        <View
          pointerEvents="none"
          style={[
            styles.cutout,
            {
              left: cutout.left,
              top: cutout.top,
              width: cutout.width,
              height: cutout.height,
              borderRadius: cutout.radius,
            },
          ]}
          testID="simulator-cutout"
        />
      ) : null}
    </View>
  );
}

function SimulatorFramePicture({ model }: { model: SimulatorViewModel }) {
  const { video, generationRef, stoppedRef, videoReadyRef, setVideo, image, imageSource, status } =
    model;
  const { diagnostic } = model;
  const onReady = useCallback(() => {
    if (video?.generation === generationRef.current && !stoppedRef.current)
      videoReadyRef.current = true;
  }, [video, generationRef, stoppedRef, videoReadyRef]);
  const onUnavailable = useCallback(() => {
    if (video?.generation !== generationRef.current || stoppedRef.current) return;
    videoReadyRef.current = false;
    setVideo(null);
  }, [video, generationRef, stoppedRef, videoReadyRef, setVideo]);
  if (video)
    return (
      <SimulatorVideo
        stream={video.stream}
        poster={image ?? undefined}
        onReady={onReady}
        onUnavailable={onUnavailable}
      />
    );
  if (image)
    return (
      <ReactNativeImage
        source={imageSource}
        style={styles.image}
        resizeMode="contain"
        testID="simulator-frame"
      />
    );
  if (diagnostic === "PREVIEW_PAID_REQUIRED") return <SimulatorPaidPlanNotice />;
  return (
    <Text style={styles.placeholder}>{status === "connecting" ? "Connecting…" : "No frame"}</Text>
  );
}

/** Store builds without in-app plans must not send people to buy one. */
function SimulatorPaidPlanNotice() {
  return (
    <Text accessibilityRole="alert" style={styles.placeholder}>
      {areInAppSubscriptionsEnabled()
        ? "This needs a paid plan. Viewing from outside the computer’s network is part of Amble Premium and above. On the same network it works on Free."
        : "Remote viewing is unavailable here. Connect from the computer’s local network."}
    </Text>
  );
}

function SimulatorActionHint({ label, children }: { label: string; children: ReactElement }) {
  return (
    <Tooltip delayDuration={0} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="bottom">
        <Text style={styles.hint}>{label}</Text>
      </TooltipContent>
    </Tooltip>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, gap: theme.spacing[2], backgroundColor: theme.colors.surface1 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    alignItems: "center",
  },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.base, fontWeight: "600" },
  status: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  notice: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flex: 1 },
  hint: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.sm },
  viewport: {
    flex: 1,
    minHeight: 360,
    // Fill the panel's remaining height without shrinking the device to a tiny
    // thumbnail. Compact panels scroll; larger panels can grow with the window.
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#000",
    overflow: "hidden",
  },
  image: { width: "100%", height: "100%" },
  screen: { overflow: "hidden" },
  cutout: { position: "absolute", backgroundColor: "#000" },
  fillViewport: { minHeight: 0 },
  fullscreenTitle: { flexShrink: 1 },
  placeholder: { color: "#fff" },
  route: {
    position: "absolute",
    left: theme.spacing[1],
    bottom: theme.spacing[1],
    paddingHorizontal: theme.spacing[1],
    borderRadius: theme.borderRadius.md,
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  routeText: { color: "#fff", fontSize: theme.fontSize.sm },
  controls: { flexDirection: "row", gap: theme.spacing[2], alignItems: "center", flexWrap: "wrap" },
  hidden: { display: "none" },
  input: {
    flex: 1,
    minWidth: 140,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    color: theme.colors.foreground,
    padding: theme.spacing[2],
  },
  button: {
    minHeight: 40,
    paddingHorizontal: theme.spacing[3],
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface3,
  },
  buttonText: { color: theme.colors.foreground },
}));
