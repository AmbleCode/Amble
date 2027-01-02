// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { Buffer } from "buffer";
import type { AgentStreamEventPayload, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type { BotLiveVoice } from "@getpaseo/protocol/bot-live-voice";
import {
  hostUsesAccountVoice,
  managedVoiceAllowed,
  managedVoiceUsage,
} from "@/features/voice/managed-voice";
import { resolveVoiceUnavailableMessage } from "@/utils/server-info-capabilities";
import type { DaemonServerInfo } from "@/stores/session-store";
import type { AudioEngine } from "@/audio";
import type { ThinkingCue } from "@/voice/thinking-cue";

const THIRD_PARTY_AI_MESSAGE =
  "Voice mode sends audio to Groq. Turn on Groq in Settings > AI & Agents > Connections.";
const PCM_MIME_TYPE = "audio/pcm;rate=16000;bits=16";
const KEEP_AWAKE_TAG = "paseo:voice";
const THINKING_TONE_REPEAT_GAP_MS = 350;
/**
 * A reply is spoken as one TTS segment per sentence, and the daemon starts the next segment
 * only once the current one has finished playing, so a reply in progress is punctuated by short
 * silences. The cue is for a wait the user cannot otherwise explain, so it starts only once the
 * silence has outlasted those gaps.
 */
const THINKING_TONE_MIN_SILENCE_MS = 1500;
const DISPLAY_VOLUME_PUBLISH_INTERVAL_MS = 120;
const DISPLAY_VOLUME_CHANGE_EPSILON = 0.02;
const DISPLAY_VOLUME_ATTACK = 0.35;
const DISPLAY_VOLUME_RELEASE = 0.18;

type TurnEventType = Extract<
  AgentStreamEventPayload["type"],
  "turn_started" | "turn_completed" | "turn_failed" | "turn_canceled"
>;

export type VoiceRuntimePhase =
  | "disabled"
  | "starting"
  | "listening"
  | "submitting"
  | "waiting"
  | "playing"
  | "stopping";

/**
 * Which voice the call speaks with: `none` asked for no particular voice, `applied` is the bot's
 * own voice confirmed by the computer, `default` is the computer's own voice because it could not
 * (or does not know how to) speak the bot's.
 */
export type VoiceRuntimeBotVoiceStatus = "none" | "applied" | "default";

export interface VoiceRuntimeStartOptions {
  voice?: BotLiveVoice;
}

export interface VoiceRuntimeSnapshot {
  phase: VoiceRuntimePhase;
  isVoiceMode: boolean;
  isVoiceSwitching: boolean;
  isMuted: boolean;
  isOutputMuted: boolean;
  /** Local capture start, not a host receipt's independent call identity. */
  callStartedAt: number | null;
  userCaption: string;
  assistantCaption: string;
  activeServerId: string | null;
  activeAgentId: string | null;
  botVoiceStatus: VoiceRuntimeBotVoiceStatus;
  turnFailed?: boolean;
}

export interface VoiceRuntimeTelemetrySnapshot {
  volume: number;
  isSpeaking: boolean;
  segmentDuration: number;
}

export interface VoiceSessionAdapter {
  serverId: string;
  setVoiceMode(
    enabled: boolean,
    agentId?: string,
    voice?: BotLiveVoice,
    carPlay?: boolean,
    voiceApprovals?: { allow: boolean },
  ): Promise<{ voiceApplied?: boolean } | void>;
  sendVoiceAudioChunk(audioData: string, mimeType: string): Promise<void>;
  audioPlayed(chunkId: string): Promise<void>;
  abortRequest(speechOnly?: boolean): Promise<void>;
  setAssistantAudioPlaying(isPlaying: boolean): void;
}

export interface VoiceRuntimeDeps {
  engine: AudioEngine;
  getServerInfo(serverId: string): DaemonServerInfo | null;
  /** The person's third-party AI switch for hosted voice. Re-read before audio leaves. */
  isThirdPartyAiAllowed(): boolean;
  activateKeepAwake(tag: string): Promise<void>;
  deactivateKeepAwake(tag: string): Promise<void>;
  loadThinkingCue(): Promise<ThinkingCue>;
  isCarPlayConnected?(): boolean;
  /** The phone's "Allow by voice" switch, read when a car call starts. */
  carPlayVoiceAllow?(): boolean;
  endSystemCall?(): void;
}

interface RuntimeSessionState {
  adapter: VoiceSessionAdapter;
  connected: boolean;
}

interface ContinuousVoiceUploader {
  reset(): void;
  pushPcmChunk(chunk: Uint8Array): void;
}

interface RuntimeState {
  snapshot: VoiceRuntimeSnapshot;
  telemetry: VoiceRuntimeTelemetrySnapshot;
  turnInProgress: boolean;
  serverSpeechDetected: boolean;
  transportReady: boolean;
  generation: number;
  segmentDurationTimer: ReturnType<typeof setInterval> | null;
  lastDisplayVolumePublishMs: number;
  serverSpeechStartedAt: number | null;
}

type CallCommand = Extract<
  SessionOutboundMessage,
  { type: "transcription_result" }
>["payload"]["callCommand"];
type AudioOutputPayload = Extract<SessionOutboundMessage, { type: "audio_output" }>["payload"];

interface StreamingPlaybackChunk {
  id: string;
  chunkIndex: number;
  source: { arrayBuffer(): Promise<ArrayBuffer>; size: number; type: string };
}

interface StreamingPlaybackGroup {
  groupId: string;
  isVoiceMode: boolean;
  shouldPlay: boolean;
  chunks: Map<number, StreamingPlaybackChunk>;
  nextChunkToPlay: number;
  finalChunkIndex: number | null;
  started: boolean;
  ackedChunkIds: Set<string>;
}

interface RuntimePlaybackState {
  groups: Map<string, StreamingPlaybackGroup>;
  orderedGroupIds: string[];
  activeGroupId: string | null;
  processing: boolean;
  generation: number;
}

interface CueState {
  controller: AbortController | null;
  timeout: ReturnType<typeof setTimeout> | null;
}

const INITIAL_SNAPSHOT: VoiceRuntimeSnapshot = {
  phase: "disabled",
  isVoiceMode: false,
  isVoiceSwitching: false,
  isMuted: false,
  isOutputMuted: false,
  callStartedAt: null,
  userCaption: "",
  assistantCaption: "",
  activeServerId: null,
  activeAgentId: null,
  botVoiceStatus: "none",
  turnFailed: false,
};

const INITIAL_TELEMETRY: VoiceRuntimeTelemetrySnapshot = {
  volume: 0,
  isSpeaking: false,
  segmentDuration: 0,
};

let nextVoiceRuntimeInstanceId = 1;

function snapshotsEqual(left: VoiceRuntimeSnapshot, right: VoiceRuntimeSnapshot): boolean {
  return (
    left.phase === right.phase &&
    left.isVoiceMode === right.isVoiceMode &&
    left.isVoiceSwitching === right.isVoiceSwitching &&
    left.isMuted === right.isMuted &&
    left.isOutputMuted === right.isOutputMuted &&
    left.callStartedAt === right.callStartedAt &&
    left.userCaption === right.userCaption &&
    left.assistantCaption === right.assistantCaption &&
    left.activeServerId === right.activeServerId &&
    left.activeAgentId === right.activeAgentId &&
    left.botVoiceStatus === right.botVoiceStatus &&
    left.turnFailed === right.turnFailed
  );
}

function telemetryEqual(
  left: VoiceRuntimeTelemetrySnapshot,
  right: VoiceRuntimeTelemetrySnapshot,
): boolean {
  return (
    left.volume === right.volume &&
    left.isSpeaking === right.isSpeaking &&
    left.segmentDuration === right.segmentDuration
  );
}

export interface VoiceRuntime {
  /** Re-reads the host's managed voice allowance and pauses new input once it is spent. */
  refreshAccess(): void;
  subscribe(listener: () => void): () => void;
  getSnapshot(): VoiceRuntimeSnapshot;
  subscribeTelemetry(listener: () => void): () => void;
  getTelemetrySnapshot(): VoiceRuntimeTelemetrySnapshot;
  registerSession(adapter: VoiceSessionAdapter): () => void;
  updateSessionConnection(serverId: string, connected: boolean): void;
  handleCapturePcm(chunk: Uint8Array): void;
  handleCaptureVolume(level: number): void;
  handleAudioOutput(serverId: string, payload: AudioOutputPayload): void;
  startVoice(serverId: string, agentId: string, options?: VoiceRuntimeStartOptions): Promise<void>;
  stopVoice(): Promise<void>;
  destroy(): Promise<void>;
  /** Stops the assistant's spoken reply and goes back to listening. */
  stopReply(): void;
  stopSpeaking(): void;
  pauseIdleMicrophone(): void;
  toggleMute(): void;
  toggleOutputMute(): void;
  isVoiceModeForAgent(serverId: string, agentId: string): boolean;
  shouldPlayVoiceAudio(serverId: string): boolean;
  onAssistantAudioStarted(serverId: string): void;
  onAssistantAudioFinished(serverId: string): void;
  onTranscriptionResult(serverId: string, text: string, callCommand?: CallCommand): void;
  onVoiceTurnFailed(serverId: string): void;
  onAssistantMessage(serverId: string, agentId: string, text: string): void;
  onServerSpeechStateChanged(serverId: string, isSpeaking: boolean): void;
  onTurnEvent(serverId: string, agentId: string, eventType: TurnEventType): void;
}

export function createVoiceRuntime(deps: VoiceRuntimeDeps): VoiceRuntime {
  const instanceId = nextVoiceRuntimeInstanceId++;
  // The bot voice asked for this call; kept so a reconnect asks the computer for it again.
  let requestedBotVoice: BotLiveVoice | null = null;
  let carPlayCall = false;
  let carPlayVoiceAllow = false;
  let speechStopped = false;
  // Preserve the original request shape for a call without overrides.
  const enableVoiceMode = (adapter: VoiceSessionAdapter, agentId: string) =>
    carPlayCall
      ? adapter.setVoiceMode(true, agentId, requestedBotVoice ?? undefined, true, {
          allow: carPlayVoiceAllow,
        })
      : requestedBotVoice
        ? adapter.setVoiceMode(true, agentId, requestedBotVoice)
        : adapter.setVoiceMode(true, agentId);
  /** A call that starts with the car connected stays a car call until it ends. */
  const readCarCall = () => {
    carPlayCall = deps.isCarPlayConnected?.() === true;
    carPlayVoiceAllow = deps.carPlayVoiceAllow?.() === true;
  };
  const listeners = new Set<() => void>();
  const telemetryListeners = new Set<() => void>();
  const sessions = new Map<string, RuntimeSessionState>();
  const state: RuntimeState = {
    snapshot: INITIAL_SNAPSHOT,
    telemetry: INITIAL_TELEMETRY,
    turnInProgress: false,
    serverSpeechDetected: false,
    transportReady: false,
    generation: 0,
    segmentDurationTimer: null,
    lastDisplayVolumePublishMs: 0,
    serverSpeechStartedAt: null,
  };
  const playback: RuntimePlaybackState = {
    groups: new Map(),
    orderedGroupIds: [],
    activeGroupId: null,
    processing: false,
    generation: 0,
  };
  const cue: CueState = {
    controller: null,
    timeout: null,
  };
  let ownedVoiceOutput: AbortController | null = null;
  const playOwnedChunk = async (source: Parameters<AudioEngine["play"]>[0]) => {
    const controller = new AbortController();
    ownedVoiceOutput = controller;
    try {
      await deps.engine.play(source, controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) throw error;
    } finally {
      if (ownedVoiceOutput === controller) ownedVoiceOutput = null;
    }
  };

  let cueLoad: Promise<ThinkingCue> | null = null;
  function loadCue(): Promise<ThinkingCue> {
    cueLoad ??= deps.loadThinkingCue().catch((error) => {
      cueLoad = null;
      throw error;
    });
    return cueLoad;
  }
  function emit(): void {
    for (const listener of listeners) {
      listener();
    }
  }

  function emitTelemetry(): void {
    for (const listener of telemetryListeners) {
      listener();
    }
  }

  function patchSnapshot(
    patch:
      | Partial<VoiceRuntimeSnapshot>
      | ((previous: VoiceRuntimeSnapshot) => VoiceRuntimeSnapshot),
  ): void {
    const next =
      typeof patch === "function" ? patch(state.snapshot) : { ...state.snapshot, ...patch };
    if (snapshotsEqual(next, state.snapshot)) {
      return;
    }
    state.snapshot = next;
    emit();
  }

  function patchTelemetry(
    patch:
      | Partial<VoiceRuntimeTelemetrySnapshot>
      | ((previous: VoiceRuntimeTelemetrySnapshot) => VoiceRuntimeTelemetrySnapshot),
  ): void {
    const next =
      typeof patch === "function" ? patch(state.telemetry) : { ...state.telemetry, ...patch };
    if (telemetryEqual(next, state.telemetry)) {
      return;
    }
    state.telemetry = next;
    emitTelemetry();
  }

  function getActiveSession(): RuntimeSessionState | null {
    if (!state.snapshot.activeServerId) {
      return null;
    }
    return sessions.get(state.snapshot.activeServerId) ?? null;
  }

  function decodeAudioChunk(base64: string): Uint8Array {
    return Buffer.from(base64, "base64");
  }

  function toPlaybackSource(
    bytes: Uint8Array,
    format: string,
  ): { arrayBuffer(): Promise<ArrayBuffer>; size: number; type: string } {
    let mimeType: string;
    if (format === "pcm") mimeType = "audio/pcm;rate=24000;bits=16";
    else if (format === "mp3") mimeType = "audio/mpeg";
    else mimeType = `audio/${format}`;

    return {
      size: bytes.byteLength,
      type: mimeType,
      async arrayBuffer() {
        return Uint8Array.from(bytes).buffer;
      },
    };
  }

  function resetPlaybackState(): void {
    playback.generation += 1;
    playback.groups.clear();
    playback.orderedGroupIds = [];
    playback.activeGroupId = null;
    playback.processing = false;
  }

  function activateNextPlaybackGroup(): void {
    while (playback.orderedGroupIds.length > 0) {
      const groupId = playback.orderedGroupIds[0];
      if (playback.groups.has(groupId)) {
        playback.activeGroupId = groupId;
        return;
      }
      playback.orderedGroupIds.shift();
    }
    playback.activeGroupId = null;
  }

  function retireFinishedGroup(
    group: { groupId: string; started: boolean; isVoiceMode: boolean },
    serverId: string,
  ): void {
    playback.groups.delete(group.groupId);
    if (playback.orderedGroupIds[0] === group.groupId) {
      playback.orderedGroupIds.shift();
    } else {
      playback.orderedGroupIds = playback.orderedGroupIds.filter(
        (value) => value !== group.groupId,
      );
    }
    if (group.started && group.isVoiceMode) {
      api.onAssistantAudioFinished(serverId);
    }
  }

  function acknowledgeChunk(chunkId: string): void {
    const activeSession = getActiveSession();
    if (!activeSession) {
      return;
    }
    void activeSession.adapter.audioPlayed(chunkId).catch((error) => {
      console.warn("[VoiceRuntime] Failed to confirm audio playback:", error);
    });
  }

  async function processPlaybackQueue(serverId: string): Promise<void> {
    if (playback.processing) {
      return;
    }

    playback.processing = true;
    const generation = playback.generation;
    try {
      while (playback.activeGroupId) {
        if (generation !== playback.generation) {
          return;
        }

        const group = playback.groups.get(playback.activeGroupId);
        if (!group) {
          activateNextPlaybackGroup();
          continue;
        }

        const nextChunk = group.chunks.get(group.nextChunkToPlay);
        if (!nextChunk) {
          const groupIsFinished =
            group.finalChunkIndex !== null && group.nextChunkToPlay > group.finalChunkIndex;
          if (!groupIsFinished) {
            return;
          }
          retireFinishedGroup(group, serverId);
          activateNextPlaybackGroup();
          continue;
        }

        group.chunks.delete(group.nextChunkToPlay);

        if (group.shouldPlay && !group.started && group.isVoiceMode) {
          group.started = true;
          api.onAssistantAudioStarted(serverId);
        }

        try {
          if (group.shouldPlay) {
            await playOwnedChunk(nextChunk.source);
          }
        } catch (error) {
          if (generation !== playback.generation) {
            return;
          }
          console.error(`[VoiceRuntime] play error chunk=${group.nextChunkToPlay}:`, error);
          api.onVoiceTurnFailed(serverId);
        }

        if (generation !== playback.generation) {
          return;
        }

        if (!group.ackedChunkIds.has(nextChunk.id)) {
          group.ackedChunkIds.add(nextChunk.id);
          acknowledgeChunk(nextChunk.id);
        }

        group.nextChunkToPlay += 1;
      }
    } finally {
      if (generation === playback.generation) {
        playback.processing = false;
      }
    }
  }

  function clearSegmentDurationTimer(): void {
    if (state.segmentDurationTimer) {
      clearInterval(state.segmentDurationTimer);
      state.segmentDurationTimer = null;
    }
  }

  function reconcileSegmentDurationTimer(): void {
    if (!state.serverSpeechDetected) {
      clearSegmentDurationTimer();
      patchTelemetry((prev) => ({ ...prev, segmentDuration: 0 }));
      return;
    }

    if (state.segmentDurationTimer) {
      return;
    }

    state.segmentDurationTimer = setInterval(() => {
      const startedAt = state.serverSpeechStartedAt;
      patchTelemetry((prev) => ({
        ...prev,
        segmentDuration: startedAt ? Date.now() - startedAt : 0,
      }));
    }, 100);
  }

  function canPlayCue(): boolean {
    return (
      state.snapshot.isVoiceMode &&
      !state.snapshot.isOutputMuted &&
      !speechStopped &&
      state.snapshot.phase === "waiting" &&
      !state.telemetry.isSpeaking
    );
  }

  function stopCue(): void {
    cue.controller?.abort();
    cue.controller = null;
    if (cue.timeout) {
      clearTimeout(cue.timeout);
      cue.timeout = null;
    }
  }

  function resetCaptureTelemetry(): void {
    clearSegmentDurationTimer();
    state.serverSpeechStartedAt = null;
    patchTelemetry({ ...INITIAL_TELEMETRY });
  }

  function reconcileCue(): void {
    if (!canPlayCue()) {
      stopCue();
      return;
    }
    if (cue.controller) {
      return;
    }
    const controller = new AbortController();
    cue.controller = controller;

    const playNext = () => {
      if (controller.signal.aborted) {
        return;
      }
      let repeatDelayMs = THINKING_TONE_REPEAT_GAP_MS;
      void loadCue()
        .then((thinkingCue) => {
          repeatDelayMs += thinkingCue.durationMs;
          return deps.engine.play(thinkingCue.source, controller.signal);
        })
        .catch((error) => {
          if (controller.signal.aborted) {
            return;
          }
          console.warn(`[VoiceRuntime#${instanceId}] Cue playback failed:`, error);
        })
        .finally(() => {
          if (controller.signal.aborted) {
            return;
          }
          cue.timeout = setTimeout(playNext, repeatDelayMs);
        });
    };

    cue.timeout = setTimeout(playNext, THINKING_TONE_MIN_SILENCE_MS);
  }

  const uploader: ContinuousVoiceUploader = {
    reset() {},
    pushPcmChunk(chunk) {
      const activeSession = getActiveSession();
      if (
        !activeSession ||
        !state.transportReady ||
        !state.snapshot.isVoiceMode ||
        chunk.byteLength === 0
      ) {
        return;
      }

      const base64 = Buffer.from(chunk).toString("base64");

      void activeSession.adapter.sendVoiceAudioChunk(base64, PCM_MIME_TYPE).catch((error) => {
        console.error(`[VoiceRuntime#${instanceId}] Failed to send audio chunk:`, error);
      });
    },
  };

  function resetToDisabledState(): void {
    state.transportReady = false;
    state.turnInProgress = false;
    state.serverSpeechDetected = false;
    state.lastDisplayVolumePublishMs = 0;
    requestedBotVoice = null;
    carPlayCall = false;
    speechStopped = false;
    uploader.reset();
    resetCaptureTelemetry();
    patchSnapshot({ ...INITIAL_SNAPSHOT });
  }

  function publishDisplayVolume(level: number, nowMs: number): void {
    const previousVolume = state.telemetry.volume;
    const smoothing = level >= previousVolume ? DISPLAY_VOLUME_ATTACK : DISPLAY_VOLUME_RELEASE;
    const nextVolume = Math.max(
      0,
      Math.min(1, previousVolume + (level - previousVolume) * smoothing),
    );
    const enoughTimeElapsed =
      nowMs - state.lastDisplayVolumePublishMs >= DISPLAY_VOLUME_PUBLISH_INTERVAL_MS;
    const enoughChange = Math.abs(nextVolume - previousVolume) >= DISPLAY_VOLUME_CHANGE_EPSILON;

    if (!enoughTimeElapsed && !enoughChange) {
      return;
    }

    state.lastDisplayVolumePublishMs = nowMs;
    patchTelemetry((prev) => ({
      ...prev,
      volume: Number(nextVolume.toFixed(3)),
    }));
  }

  async function performLocalStop(): Promise<void> {
    stopCue();
    uploader.reset();
    resetPlaybackState();
    deps.engine.stop();
    deps.engine.clearQueue();
    await deps.engine.stopCapture().catch(() => undefined);
    await deps.deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined);
    getActiveSession()?.adapter.setAssistantAudioPlaying(false);
    resetToDisabledState();
  }

  // Account voice transcribes at Groq; a `guest` allowance is the computer's own speech model.
  // A computer that advertises account voice without a current tier counts as Groq.
  function consentMissing(serverId: string): boolean {
    if (deps.isThirdPartyAiAllowed()) return false;
    const info = deps.getServerInfo(serverId);
    const capabilities = info?.capabilities;
    if (!capabilities || !("ambleVoice" in capabilities)) return false;
    return managedVoiceUsage(info)?.tier !== "guest";
  }

  function stopWithoutConsent(serverId: string): boolean {
    if (!consentMissing(serverId)) return false;
    void api.stopVoice().catch(() => undefined);
    return true;
  }

  async function resyncVoiceMode(serverId: string): Promise<void> {
    if (!acceptsVoiceEvents(serverId) || !state.snapshot.activeAgentId) {
      return;
    }

    const activeSession = getActiveSession();
    if (!activeSession || !activeSession.connected || stopWithoutConsent(serverId)) {
      return;
    }

    const generation = state.generation;
    patchSnapshot((prev) => ({ ...prev, isVoiceSwitching: true }));
    try {
      const ack = await enableVoiceMode(activeSession.adapter, state.snapshot.activeAgentId);
      // A Stop or a restart since then owns the state now.
      if (generation === state.generation) {
        if (requestedBotVoice) {
          const status = ack && ack.voiceApplied === true ? "applied" : "default";
          patchSnapshot((prev) => ({ ...prev, botVoiceStatus: status }));
        }
        state.transportReady = true;
      }
    } finally {
      if (generation === state.generation) {
        patchSnapshot((prev) => ({ ...prev, isVoiceSwitching: false }));
      }
    }
  }

  let inputPaused = false;
  let resumeGeneration: number | null = null;

  function silenceSpeech(serverId: string): void {
    speechStopped = true;
    stopCue();
    for (const group of playback.groups.values()) {
      group.shouldPlay = false;
      group.started = false;
    }
    ownedVoiceOutput?.abort();
    api.onAssistantAudioFinished(serverId);
  }

  function pauseInput(): void {
    inputPaused = true;
    uploader.reset();
    stopCue();
    if (!deps.engine.isMuted()) deps.engine.toggleMute();
    void deps.engine.stopCapture().catch(() => undefined);
    resetCaptureTelemetry();
    patchSnapshot({ isMuted: true });
  }
  // A host that advertises a managed allowance can spend it; one that advertises none
  // (local speech) is never blocked here.
  function managedInputBlocked(serverId: string): boolean {
    const info = deps.getServerInfo(serverId);
    const advertised = hostUsesAccountVoice(info) || managedVoiceUsage(info) !== null;
    return advertised && !managedVoiceAllowed(info);
  }

  function acceptsVoiceEvents(serverId: string): boolean {
    return (
      state.snapshot.isVoiceMode &&
      state.snapshot.activeServerId === serverId &&
      state.snapshot.phase !== "stopping" &&
      state.snapshot.phase !== "disabled"
    );
  }

  const api: VoiceRuntime = {
    refreshAccess() {
      const serverId = state.snapshot.activeServerId;
      if (!serverId || !state.snapshot.isVoiceMode) return;
      if (state.transportReady && stopWithoutConsent(serverId)) return;
      if (inputPaused || !managedInputBlocked(serverId)) return;
      // Let the last accepted transcript and response finish; stop only new input.
      pauseInput();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    getSnapshot() {
      return state.snapshot;
    },

    subscribeTelemetry(listener) {
      telemetryListeners.add(listener);
      return () => {
        telemetryListeners.delete(listener);
      };
    },

    getTelemetrySnapshot() {
      return state.telemetry;
    },

    registerSession(adapter) {
      sessions.set(adapter.serverId, {
        adapter,
        connected: true,
      });

      return () => {
        const activeServerId = state.snapshot.activeServerId;
        sessions.delete(adapter.serverId);
        if (activeServerId === adapter.serverId) {
          void performLocalStop();
        }
      };
    },

    updateSessionConnection(serverId, connected) {
      const session = sessions.get(serverId);
      if (!session) {
        return;
      }
      session.connected = connected;
      if (state.snapshot.activeServerId !== serverId) {
        return;
      }
      if (!connected) {
        state.transportReady = false;
        return;
      }
      void resyncVoiceMode(serverId);
    },

    handleCapturePcm(chunk) {
      if (!state.snapshot.isVoiceMode || state.snapshot.isMuted) {
        return;
      }
      const serverId = state.snapshot.activeServerId;
      if (serverId && state.transportReady && stopWithoutConsent(serverId)) return;
      if (serverId && managedInputBlocked(serverId)) {
        api.refreshAccess();
        return;
      }
      uploader.pushPcmChunk(chunk);
    },

    handleCaptureVolume(level) {
      if (state.snapshot.phase === "stopping") return;
      const nowMs = Date.now();
      const displayLevel = state.snapshot.isMuted ? 0 : level;
      publishDisplayVolume(displayLevel, nowMs);
      if (!state.snapshot.isVoiceMode || state.snapshot.isMuted) {
        patchTelemetry((prev) => ({
          ...prev,
          isSpeaking: false,
          segmentDuration: 0,
        }));
        return;
      }

      patchTelemetry((prev) => ({
        ...prev,
        isSpeaking: state.serverSpeechDetected,
      }));
      reconcileSegmentDurationTimer();
      reconcileCue();
    },

    handleAudioOutput(serverId, payload) {
      if (
        serverId !== state.snapshot.activeServerId ||
        !state.snapshot.isVoiceMode ||
        !payload.isVoiceMode
      ) {
        return;
      }

      if (state.snapshot.phase === "stopping") {
        acknowledgeChunk(payload.id);
        return;
      }

      const groupId = payload.groupId ?? payload.id;
      const chunkIndex = payload.chunkIndex ?? 0;
      const decoded = decodeAudioChunk(payload.audio);

      let group = playback.groups.get(groupId);
      if (!group) {
        group = {
          groupId,
          isVoiceMode: payload.isVoiceMode,
          shouldPlay: api.shouldPlayVoiceAudio(serverId),
          chunks: new Map(),
          nextChunkToPlay: 0,
          finalChunkIndex: null,
          started: false,
          ackedChunkIds: new Set(),
        };
        playback.groups.set(groupId, group);
        playback.orderedGroupIds.push(groupId);
        if (!playback.activeGroupId) {
          playback.activeGroupId = groupId;
        }
      }

      group.chunks.set(chunkIndex, {
        id: payload.id,
        chunkIndex,
        source: toPlaybackSource(decoded, payload.format),
      });
      if (payload.isLastChunk) {
        group.finalChunkIndex = chunkIndex;
      }

      void processPlaybackQueue(serverId);
    },

    async startVoice(serverId, agentId, options) {
      const session = sessions.get(serverId);
      if (!session) {
        throw new Error(`Voice runtime is not ready for host ${serverId}`);
      }
      if (!session.connected) {
        throw new Error(`Host ${serverId} is not connected`);
      }

      const serverInfo = deps.getServerInfo(serverId);
      const unavailableMessage = resolveVoiceUnavailableMessage({
        serverInfo,
        mode: "voice",
      });
      if (unavailableMessage) {
        throw new Error(unavailableMessage);
      }
      if (consentMissing(serverId)) {
        throw new Error(THIRD_PARTY_AI_MESSAGE);
      }

      const previousServerId = state.snapshot.activeServerId;
      const previousAgentId = state.snapshot.activeAgentId;
      const generation = state.generation + 1;
      let enabledCurrentVoiceMode = false;
      state.generation = generation;
      state.transportReady = false;
      patchSnapshot((prev) => ({
        ...prev,
        isVoiceSwitching: true,
        phase: "starting",
        activeServerId: serverId,
        activeAgentId: agentId,
        botVoiceStatus: "none",
        turnFailed: false,
        callStartedAt: null,
        userCaption: "",
        assistantCaption: "",
      }));

      try {
        if (
          state.snapshot.isVoiceMode &&
          previousServerId &&
          (previousServerId !== serverId || previousAgentId !== agentId)
        ) {
          const previousSession = sessions.get(previousServerId);
          if (previousSession) {
            previousSession.adapter.setAssistantAudioPlaying(false);
            await previousSession.adapter.setVoiceMode(false);
          }
        }

        await deps.activateKeepAwake(KEEP_AWAKE_TAG).catch((error) => {
          console.warn("[VoiceRuntime] Failed to activate keep-awake:", error);
        });

        await deps.engine.initialize();
        requestedBotVoice = options?.voice ?? null;
        readCarCall();
        speechStopped = false;
        const ack = await enableVoiceMode(session.adapter, agentId);
        enabledCurrentVoiceMode = true;
        if (requestedBotVoice && state.generation === generation) {
          // A host that did not confirm the voice speaks its own; never claim the bot's.
          const status = ack && ack.voiceApplied === true ? "applied" : "default";
          patchSnapshot((prev) => ({ ...prev, botVoiceStatus: status }));
        }
        await deps.engine.startCapture();
        if (state.generation !== generation) {
          return;
        }

        state.transportReady = true;
        inputPaused = false;
        state.turnInProgress = false;
        uploader.reset();
        resetCaptureTelemetry();
        patchSnapshot((prev) => ({
          ...prev,
          isVoiceMode: true,
          isVoiceSwitching: false,
          phase: "listening",
          callStartedAt: Date.now(),
          isMuted: deps.engine.isMuted(),
        }));
      } catch (error) {
        if (enabledCurrentVoiceMode) {
          await session.adapter.setVoiceMode(false).catch(() => undefined);
        }
        await performLocalStop();
        throw error;
      }
    },

    async stopVoice() {
      const activeSession = getActiveSession();
      const generation = state.generation + 1;
      state.generation = generation;
      patchSnapshot((prev) => ({
        ...prev,
        isVoiceSwitching: true,
        phase: "stopping",
      }));

      try {
        stopCue();
        state.serverSpeechDetected = false;
        resetCaptureTelemetry();
        uploader.reset();
        state.transportReady = false;
        resetPlaybackState();
        deps.engine.stop();
        deps.engine.clearQueue();
        activeSession?.adapter.setAssistantAudioPlaying(false);
        try {
          if (activeSession) {
            await activeSession.adapter.setVoiceMode(false);
          }
        } finally {
          // An unreachable daemon must not keep the microphone or the screen wake lock held.
          await deps.engine.stopCapture().catch(() => undefined);
          await deps.deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined);
        }
      } finally {
        if (state.generation === generation) {
          resetToDisabledState();
        }
      }
    },

    async destroy() {
      await this.stopVoice().catch(() => undefined);
      await deps.engine.destroy();
      listeners.clear();
      telemetryListeners.clear();
      sessions.clear();
    },

    stopReply() {
      if (!state.snapshot.isVoiceMode) return;
      if (state.snapshot.phase !== "playing" && playback.groups.size === 0) return;
      const activeSession = getActiveSession();
      stopCue();
      resetPlaybackState();
      deps.engine.stop();
      deps.engine.clearQueue();
      activeSession?.adapter.setAssistantAudioPlaying(false);
      state.turnInProgress = false;
      if (state.snapshot.phase === "playing") {
        patchSnapshot((prev) => ({ ...prev, phase: "listening" }));
      }
      void activeSession?.adapter.abortRequest().catch(() => undefined);
    },

    stopSpeaking() {
      const serverId = state.snapshot.activeServerId;
      if (!serverId || !state.snapshot.isVoiceMode || state.snapshot.phase === "stopping") return;
      silenceSpeech(serverId);
      void getActiveSession()
        ?.adapter.abortRequest(true)
        .catch(() => undefined);
    },

    pauseIdleMicrophone() {
      if (
        state.snapshot.phase !== "listening" ||
        state.snapshot.isMuted ||
        state.telemetry.isSpeaking
      )
        return;
      pauseInput();
    },

    toggleMute() {
      if (inputPaused) {
        const serverId = state.snapshot.activeServerId;
        if (!serverId || managedInputBlocked(serverId)) return;
        const generation = state.generation;
        if (resumeGeneration === generation) return;
        resumeGeneration = generation;
        void deps.engine
          .startCapture()
          .then(async () => {
            if (generation !== state.generation || managedInputBlocked(serverId)) {
              await deps.engine.stopCapture();
              return undefined;
            }
            inputPaused = false;
            if (deps.engine.isMuted()) deps.engine.toggleMute();
            patchSnapshot((prev) => ({ ...prev, isMuted: false }));
            return undefined;
          })
          .catch(() => api.onVoiceTurnFailed(serverId))
          .finally(() => {
            if (resumeGeneration === generation) resumeGeneration = null;
          });
        return;
      }
      const nextMuted = deps.engine.toggleMute();
      if (nextMuted) {
        uploader.reset();
        resetCaptureTelemetry();
        patchSnapshot((prev) => ({
          ...prev,
          isMuted: true,
        }));
        reconcileCue();
        return;
      }

      patchSnapshot((prev) => ({ ...prev, isMuted: false }));
    },

    toggleOutputMute() {
      if (!state.snapshot.isVoiceMode || state.snapshot.phase === "stopping") return;
      const muted = !state.snapshot.isOutputMuted;
      patchSnapshot((prev) => ({ ...prev, isOutputMuted: muted }));
      if (muted) {
        stopCue();
        // Cancel only this runtime's playback. Other shared-engine consumers
        // (for example plugin audio) keep their own playback and queue.
        ownedVoiceOutput?.abort();
      }
      const serverId = state.snapshot.activeServerId;
      for (const group of playback.groups.values()) {
        group.shouldPlay = !!serverId && api.shouldPlayVoiceAudio(serverId);
        if (muted) group.started = false;
      }
      if (muted && serverId) api.onAssistantAudioFinished(serverId);
      reconcileCue();
    },

    isVoiceModeForAgent(serverId, agentId) {
      return (
        state.snapshot.isVoiceMode &&
        state.snapshot.activeServerId === serverId &&
        state.snapshot.activeAgentId === agentId
      );
    },

    shouldPlayVoiceAudio(serverId) {
      return (
        state.snapshot.isVoiceMode &&
        !state.snapshot.isOutputMuted &&
        !speechStopped &&
        state.snapshot.activeServerId === serverId &&
        state.snapshot.phase !== "stopping" &&
        state.snapshot.phase !== "disabled"
      );
    },

    onAssistantAudioStarted(serverId) {
      if (!acceptsVoiceEvents(serverId)) {
        return;
      }
      stopCue();
      getActiveSession()?.adapter.setAssistantAudioPlaying(true);
      patchSnapshot((prev) => ({ ...prev, phase: "playing" }));
    },

    onAssistantAudioFinished(serverId) {
      if (state.snapshot.activeServerId !== serverId) {
        return;
      }

      getActiveSession()?.adapter.setAssistantAudioPlaying(false);
      if (!acceptsVoiceEvents(serverId)) {
        return;
      }

      if (state.turnInProgress) {
        patchSnapshot((prev) => ({ ...prev, phase: "waiting" }));
        reconcileCue();
        return;
      }

      patchSnapshot((prev) => ({ ...prev, phase: "listening" }));
      reconcileCue();
    },

    onTranscriptionResult(serverId, text, callCommand) {
      if (!acceptsVoiceEvents(serverId)) {
        return;
      }

      if (callCommand === "hangUp" && carPlayCall) {
        deps.endSystemCall?.();
        void api.stopVoice().catch(() => undefined);
        return;
      }
      if (callCommand === "stopSpeaking" && carPlayCall) {
        silenceSpeech(serverId);
        return;
      }
      if (text.trim()) {
        speechStopped = false;
        state.turnInProgress = true;
        patchSnapshot((prev) => ({
          ...prev,
          phase: "waiting",
          turnFailed: false,
          userCaption: text.slice(-4000),
          assistantCaption: "",
        }));
        reconcileCue();
        return;
      }

      state.turnInProgress = false;
      patchSnapshot((prev) => ({ ...prev, phase: "listening" }));
      stopCue();
    },

    onVoiceTurnFailed(serverId) {
      if (
        serverId !== state.snapshot.activeServerId ||
        !state.snapshot.isVoiceMode ||
        state.snapshot.phase === "stopping"
      )
        return;
      state.turnInProgress = false;
      patchSnapshot({
        phase: state.snapshot.phase === "playing" ? "playing" : "listening",
        turnFailed: true,
      });
      stopCue();
    },

    onAssistantMessage(serverId, agentId, text) {
      if (!api.isVoiceModeForAgent(serverId, agentId) || state.snapshot.phase === "stopping")
        return;
      patchSnapshot((prev) => ({ ...prev, assistantCaption: text.slice(-4000) }));
    },

    onServerSpeechStateChanged(serverId, isSpeaking) {
      if (!acceptsVoiceEvents(serverId)) {
        return;
      }

      state.serverSpeechDetected = isSpeaking;
      state.serverSpeechStartedAt = isSpeaking ? (state.serverSpeechStartedAt ?? Date.now()) : null;
      if (isSpeaking) {
        patchSnapshot({ turnFailed: false });
        const shouldInterruptPlayback =
          state.snapshot.phase === "playing" || playback.groups.size > 0;
        resetPlaybackState();
        stopCue();
        if (shouldInterruptPlayback) {
          deps.engine.stop();
          deps.engine.clearQueue();
        }
        getActiveSession()?.adapter.setAssistantAudioPlaying(false);
      }
      patchTelemetry((prev) => ({
        ...prev,
        isSpeaking,
      }));
      reconcileSegmentDurationTimer();
      reconcileCue();
    },

    onTurnEvent(serverId, agentId, eventType) {
      if (!acceptsVoiceEvents(serverId) || state.snapshot.activeAgentId !== agentId) {
        return;
      }

      if (eventType === "turn_failed") {
        api.onVoiceTurnFailed(serverId);
        return;
      }
      if (eventType === "turn_started") {
        speechStopped = false;
        patchSnapshot({ turnFailed: false });
        state.turnInProgress = true;
        if (state.snapshot.phase !== "playing") {
          patchSnapshot((prev) => ({ ...prev, phase: "waiting" }));
          reconcileCue();
        }
        return;
      }

      state.turnInProgress = false;
      if (state.snapshot.phase !== "playing") {
        patchSnapshot((prev) => ({ ...prev, phase: "listening" }));
      }
      stopCue();
    },
  };

  return api;
}
