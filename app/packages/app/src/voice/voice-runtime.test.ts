// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DaemonServerInfo } from "@/stores/session-store";
import type { AudioEngine } from "@/audio";
import { createVoiceRuntime, type VoiceSessionAdapter } from "@/voice/voice-runtime";
import { loadThinkingCue } from "@/voice/thinking-cue";
import { REALTIME_VOICE_VAD_CONFIG } from "@/voice/realtime-voice-config";

const CUE_MIME_TYPE = "audio/pcm;rate=16000;bits=16";
const THINKING_TONE_MIN_SILENCE_MS = 1500;
const SEGMENT_MIME_TYPE = "audio/pcm;rate=24000;bits=16";

// Resolved before fake timers install so cue loading never waits on real module IO.
const preloadedCue = await loadThinkingCue();
const loadPreloadedCue = async () => preloadedCue;

function createAudioEngineMock(): AudioEngine {
  return {
    initialize: vi.fn().mockResolvedValue(undefined),
    destroy: vi.fn().mockResolvedValue(undefined),
    startCapture: vi.fn().mockResolvedValue(undefined),
    stopCapture: vi.fn().mockResolvedValue(undefined),
    toggleMute: vi.fn().mockReturnValue(true),
    isMuted: vi.fn().mockReturnValue(false),
    play: vi.fn().mockResolvedValue(0.1),
    stop: vi.fn(),
    clearQueue: vi.fn(),
    isPlaying: vi.fn().mockReturnValue(false),
  };
}

function createSessionAdapter(serverId = "server-1"): VoiceSessionAdapter {
  return {
    serverId,
    setVoiceMode: vi.fn().mockResolvedValue(undefined),
    sendVoiceAudioChunk: vi.fn().mockResolvedValue(undefined),
    audioPlayed: vi.fn().mockResolvedValue(undefined),
    abortRequest: vi.fn().mockResolvedValue(undefined),
    setAssistantAudioPlaying: vi.fn(),
  };
}

function createAudioPayload(args: {
  id: string;
  groupId: string;
  chunkIndex: number;
  isLastChunk: boolean;
  isVoiceMode?: boolean;
}) {
  return {
    id: args.id,
    groupId: args.groupId,
    chunkIndex: args.chunkIndex,
    isLastChunk: args.isLastChunk,
    isVoiceMode: args.isVoiceMode ?? true,
    format: "pcm",
    audio: Buffer.from(`chunk-${args.chunkIndex}`).toString("base64"),
  } as const;
}

function createServerInfo(): DaemonServerInfo {
  return {
    serverId: "server-1",
    hostname: "host",
    version: "1.0.0",
    capabilities: {
      voice: {
        dictation: { enabled: true, reason: "" },
        voice: { enabled: true, reason: "" },
      },
    },
  };
}

function createRuntime(options?: {
  engine?: AudioEngine;
  getServerInfo?: (serverId: string) => DaemonServerInfo | null;
  isThirdPartyAiAllowed?: () => boolean;
  isCarPlayConnected?: () => boolean;
  carPlayVoiceAllow?: () => boolean;
}) {
  const engine = options?.engine ?? createAudioEngineMock();
  const deactivateKeepAwake = vi.fn().mockResolvedValue(undefined);
  const runtime = createVoiceRuntime({
    engine,
    getServerInfo: options?.getServerInfo ?? (() => createServerInfo()),
    isThirdPartyAiAllowed: options?.isThirdPartyAiAllowed ?? (() => true),
    activateKeepAwake: vi.fn().mockResolvedValue(undefined),
    deactivateKeepAwake,
    isCarPlayConnected: options?.isCarPlayConnected,
    carPlayVoiceAllow: options?.carPlayVoiceAllow,
    loadThinkingCue: loadPreloadedCue,
  });

  return { runtime, engine, deactivateKeepAwake };
}

describe("voice runtime", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([true, false])("tells the computer whether a car call may allow (%s)", async (allow) => {
    const adapter = createSessionAdapter();
    const { runtime } = createRuntime({
      isCarPlayConnected: () => true,
      carPlayVoiceAllow: () => allow,
    });
    runtime.registerSession(adapter);
    await runtime.startVoice("server-1", "agent-1");
    expect(adapter.setVoiceMode).toHaveBeenCalledWith(true, "agent-1", undefined, true, { allow });
    await runtime.stopVoice();
  });

  it("asks for the bot's voice and reports whether the computer confirmed it", async () => {
    const adapter = createSessionAdapter();
    const { runtime } = createRuntime();
    runtime.registerSession(adapter);
    const voice = { engine: "local", speakerId: 4 } as const;
    vi.mocked(adapter.setVoiceMode).mockResolvedValueOnce({ voiceApplied: true });
    await runtime.startVoice("server-1", "agent-1", { voice });
    expect(adapter.setVoiceMode).toHaveBeenCalledWith(true, "agent-1", voice);
    expect(runtime.getSnapshot().botVoiceStatus).toBe("applied");
    await runtime.stopVoice();
    expect(runtime.getSnapshot().botVoiceStatus).toBe("none");

    // A host that does not confirm the voice speaks its own; the call never claims the bot's.
    vi.mocked(adapter.setVoiceMode).mockResolvedValueOnce(undefined);
    await runtime.startVoice("server-1", "agent-1", { voice });
    expect(runtime.getSnapshot().botVoiceStatus).toBe("default");
    await runtime.stopVoice();

    await runtime.startVoice("server-1", "agent-1");
    expect(runtime.getSnapshot().botVoiceStatus).toBe("none");
  });

  it("owns local call timing and bounded separate captions for only the active conversation", async () => {
    const { runtime } = createRuntime();
    runtime.registerSession(createSessionAdapter());
    try {
      await runtime.startVoice("server-1", "agent-1");
      expect(runtime.getSnapshot().callStartedAt).toBe(Date.now());
      runtime.onTranscriptionResult("other-host", "not ours");
      runtime.onAssistantMessage("server-1", "other-agent", "not ours");
      expect(runtime.getSnapshot()).toMatchObject({ userCaption: "", assistantCaption: "" });
      runtime.onTranscriptionResult("server-1", "A confirmed question");
      runtime.onAssistantMessage("server-1", "agent-1", "A confirmed answer");
      expect(runtime.getSnapshot()).toMatchObject({
        userCaption: "A confirmed question",
        assistantCaption: "A confirmed answer",
      });
      runtime.onAssistantMessage("server-1", "agent-1", "x".repeat(5000));
      expect(runtime.getSnapshot().assistantCaption).toHaveLength(4000);
      await runtime.stopVoice();
      expect(runtime.getSnapshot()).toMatchObject({
        callStartedAt: null,
        userCaption: "",
        assistantCaption: "",
      });
      runtime.onAssistantMessage("server-1", "agent-1", "late answer");
      expect(runtime.getSnapshot().assistantCaption).toBe("");
    } finally {
      await runtime.destroy();
    }
  });

  it("clears the previous call timing and captions when a new conversation starts", async () => {
    const { runtime } = createRuntime();
    runtime.registerSession(createSessionAdapter());
    try {
      await runtime.startVoice("server-1", "agent-1");
      const started = runtime.getSnapshot().callStartedAt!;
      runtime.onTranscriptionResult("server-1", "Old question");
      runtime.onAssistantMessage("server-1", "agent-1", "Old answer");
      await runtime.stopVoice();
      vi.setSystemTime(started + 1000);
      await runtime.startVoice("server-1", "agent-2");
      expect(runtime.getSnapshot()).toMatchObject({
        callStartedAt: started + 1000,
        userCaption: "",
        assistantCaption: "",
      });
    } finally {
      await runtime.destroy();
    }
  });

  it("mutes voice output independently of microphone input and acknowledges skipped audio", async () => {
    const adapter = createSessionAdapter();
    const { runtime, engine } = createRuntime();
    runtime.registerSession(adapter);
    try {
      await runtime.startVoice("server-1", "agent-1");
      runtime.toggleOutputMute();
      expect(runtime.getSnapshot()).toMatchObject({ isOutputMuted: true, isMuted: false });
      expect(engine.toggleMute).not.toHaveBeenCalled();
      runtime.handleCapturePcm(new Uint8Array(32000));
      expect(adapter.sendVoiceAudioChunk).toHaveBeenCalled();
      runtime.handleAudioOutput(
        "server-1",
        createAudioPayload({
          id: "muted-1",
          groupId: "muted-group",
          chunkIndex: 0,
          isLastChunk: true,
        }),
      );
      await vi.advanceTimersByTimeAsync(0);
      expect(engine.play).not.toHaveBeenCalled();
      expect(adapter.audioPlayed).toHaveBeenCalledWith("muted-1");
      runtime.toggleOutputMute();
      runtime.handleAudioOutput(
        "server-1",
        createAudioPayload({
          id: "audible-1",
          groupId: "audible-group",
          chunkIndex: 0,
          isLastChunk: true,
        }),
      );
      await vi.advanceTimersByTimeAsync(0);
      expect(engine.play).toHaveBeenCalledWith(expect.anything(), expect.any(AbortSignal));
      expect(adapter.audioPlayed).toHaveBeenCalledWith("audible-1");
      await runtime.stopVoice();
      expect(runtime.getSnapshot().isOutputMuted).toBe(false);
    } finally {
      await runtime.destroy();
    }
  });

  it("does not play waiting cues while the speaker is muted", async () => {
    const { runtime, engine } = createRuntime();
    runtime.registerSession(createSessionAdapter());
    try {
      await runtime.startVoice("server-1", "agent-1");
      runtime.toggleOutputMute();
      runtime.onTurnEvent("server-1", "agent-1", "turn_started");
      await vi.advanceTimersByTimeAsync(THINKING_TONE_MIN_SILENCE_MS + 500);
      expect(engine.play).not.toHaveBeenCalled();
    } finally {
      await runtime.destroy();
    }
  });

  it("starts voice when adapter is ready", async () => {
    const adapter = createSessionAdapter();
    const { runtime, engine } = createRuntime();
    runtime.registerSession(adapter);

    await runtime.startVoice("server-1", "agent-1");

    expect(engine.initialize).toHaveBeenCalled();
    expect(adapter.setVoiceMode).toHaveBeenCalledWith(true, "agent-1");
    expect(engine.startCapture).toHaveBeenCalled();
    expect(runtime.getSnapshot()).toMatchObject({
      phase: "listening",
      isVoiceMode: true,
      activeServerId: "server-1",
      activeAgentId: "agent-1",
    });
  });

  it("streams continuous PCM chunks and waits after receiving a transcript", async () => {
    const adapter = createSessionAdapter();
    const { runtime } = createRuntime();
    runtime.registerSession(adapter);

    await runtime.startVoice("server-1", "agent-1");
    runtime.handleCapturePcm(new Uint8Array(32000));
    expect(runtime.getSnapshot().phase).toBe("listening");

    expect(adapter.sendVoiceAudioChunk).toHaveBeenLastCalledWith(
      expect.any(String),
      "audio/pcm;rate=16000;bits=16",
    );

    runtime.onTranscriptionResult("server-1", "hello");
    expect(runtime.getSnapshot().phase).toBe("waiting");
  });

  it("moves from listening to playing on the first assistant audio", async () => {
    const adapter = createSessionAdapter();
    const { runtime, engine: _engine } = createRuntime();
    runtime.registerSession(adapter);

    await runtime.startVoice("server-1", "agent-1");
    runtime.onAssistantAudioStarted("server-1");

    expect(runtime.getSnapshot().phase).toBe("playing");
    expect(adapter.setAssistantAudioPlaying).toHaveBeenCalledWith(true);
  });

  it("Stop ends the spoken reply, aborts the turn and listens again", async () => {
    const adapter = createSessionAdapter();
    const { runtime, engine } = createRuntime();
    runtime.registerSession(adapter);

    await runtime.startVoice("server-1", "agent-1");
    runtime.onAssistantAudioStarted("server-1");
    vi.mocked(adapter.setAssistantAudioPlaying).mockClear();

    runtime.stopReply();

    expect(runtime.getSnapshot().phase).toBe("listening");
    expect(engine.stop).toHaveBeenCalled();
    expect(engine.clearQueue).toHaveBeenCalled();
    expect(adapter.setAssistantAudioPlaying).toHaveBeenCalledWith(false);
    expect(adapter.abortRequest).toHaveBeenCalledTimes(1);
    expect(runtime.getSnapshot().isVoiceMode).toBe(true);
  });

  it("silences CarPlay reply chunks while the agent turn continues", async () => {
    const adapter = createSessionAdapter();
    const { runtime, engine } = createRuntime();
    runtime.registerSession(adapter);
    await runtime.startVoice("server-1", "agent-1");
    runtime.onTurnEvent("server-1", "agent-1", "turn_started");
    runtime.onAssistantAudioStarted("server-1");
    runtime.stopSpeaking();

    expect(adapter.abortRequest).toHaveBeenCalledExactlyOnceWith(true);
    expect(runtime.getSnapshot()).toMatchObject({ phase: "waiting", isVoiceMode: true });
    runtime.handleAudioOutput(
      "server-1",
      createAudioPayload({
        id: "late-1",
        groupId: "late",
        chunkIndex: 0,
        isLastChunk: true,
      }),
    );
    expect(adapter.audioPlayed).toHaveBeenCalledWith("late-1");
    expect(engine.play).not.toHaveBeenCalled();
  });

  it("releases the idle microphone and restarts capture when unmuted", async () => {
    const adapter = createSessionAdapter();
    const { runtime, engine } = createRuntime();
    runtime.registerSession(adapter);
    await runtime.startVoice("server-1", "agent-1");
    runtime.pauseIdleMicrophone();

    expect(engine.stopCapture).toHaveBeenCalledTimes(1);
    expect(runtime.getSnapshot()).toMatchObject({ phase: "listening", isMuted: true });
    runtime.toggleMute();
    await vi.waitFor(() => expect(runtime.getSnapshot().isMuted).toBe(false));
    expect(engine.startCapture).toHaveBeenCalledTimes(2);
  });

  it("starts playback on the first chunk before isLastChunk arrives", async () => {
    const adapter = createSessionAdapter();
    let resolvePlay!: (duration: number) => void;
    const engine = createAudioEngineMock();
    vi.mocked(engine.play).mockImplementation(
      () =>
        new Promise<number>((resolve) => {
          resolvePlay = resolve;
        }),
    );
    const { runtime } = createRuntime({ engine });
    runtime.registerSession(adapter);

    await runtime.startVoice("server-1", "agent-1");
    runtime.onTurnEvent("server-1", "agent-1", "turn_started");
    vi.mocked(engine.play).mockClear();

    runtime.handleAudioOutput(
      "server-1",
      createAudioPayload({
        id: "chunk-0",
        groupId: "group-1",
        chunkIndex: 0,
        isLastChunk: false,
      }),
    );

    await vi.waitFor(() => {
      expect(engine.play).toHaveBeenCalledTimes(1);
      expect(runtime.getSnapshot().phase).toBe("playing");
      expect(adapter.audioPlayed).not.toHaveBeenCalled();
    });

    runtime.handleAudioOutput(
      "server-1",
      createAudioPayload({
        id: "chunk-1",
        groupId: "group-1",
        chunkIndex: 1,
        isLastChunk: true,
      }),
    );

    expect(engine.play).toHaveBeenCalledTimes(1);
    resolvePlay(0.1);

    await vi.waitFor(() => {
      expect(adapter.audioPlayed).toHaveBeenCalledWith("chunk-0");
      expect(engine.play).toHaveBeenCalledTimes(2);
    });
  });

  it("acknowledges chunks only after they are consumed and finishes after the final chunk", async () => {
    const adapter = createSessionAdapter();
    const playResolvers: Array<(duration: number) => void> = [];
    const engine = createAudioEngineMock();
    vi.mocked(engine.play).mockImplementation(
      () =>
        new Promise<number>((resolve) => {
          playResolvers.push(resolve);
        }),
    );
    const { runtime } = createRuntime({ engine });
    runtime.registerSession(adapter);

    await runtime.startVoice("server-1", "agent-1");
    runtime.onTurnEvent("server-1", "agent-1", "turn_started");
    vi.mocked(engine.play).mockClear();
    playResolvers.length = 0;

    runtime.handleAudioOutput(
      "server-1",
      createAudioPayload({
        id: "chunk-0",
        groupId: "group-1",
        chunkIndex: 0,
        isLastChunk: false,
      }),
    );
    runtime.handleAudioOutput(
      "server-1",
      createAudioPayload({
        id: "chunk-1",
        groupId: "group-1",
        chunkIndex: 1,
        isLastChunk: true,
      }),
    );

    await vi.waitFor(() => {
      expect(engine.play).toHaveBeenCalledTimes(1);
    });
    expect(adapter.audioPlayed).not.toHaveBeenCalled();

    playResolvers.shift()!(0.1);
    await vi.waitFor(() => {
      expect(adapter.audioPlayed).toHaveBeenCalledWith("chunk-0");
      expect(engine.play).toHaveBeenCalledTimes(2);
    });

    playResolvers.shift()!(0.1);
    await vi.waitFor(() => {
      expect(adapter.audioPlayed).toHaveBeenCalledWith("chunk-1");
      expect(runtime.getSnapshot().phase).toBe("waiting");
    });
  });

  it("leaves playback phase unchanged after assistant playback while the turn is still active", async () => {
    const adapter = createSessionAdapter();
    const { runtime, engine } = createRuntime();
    runtime.registerSession(adapter);

    await runtime.startVoice("server-1", "agent-1");
    runtime.onTurnEvent("server-1", "agent-1", "turn_started");
    runtime.onAssistantAudioStarted("server-1");
    runtime.onAssistantAudioFinished("server-1");

    expect(runtime.getSnapshot().phase).toBe("waiting");
    await vi.advanceTimersByTimeAsync(THINKING_TONE_MIN_SILENCE_MS);
    expect(engine.play).toHaveBeenCalled();
  });

  it("starts the thinking tone once the wait for a reply outlasts an inter-segment gap", async () => {
    const adapter = createSessionAdapter();
    const { runtime, engine } = createRuntime();
    runtime.registerSession(adapter);

    await runtime.startVoice("server-1", "agent-1");
    runtime.onTurnEvent("server-1", "agent-1", "turn_started");

    expect(runtime.getSnapshot().phase).toBe("waiting");
    await vi.advanceTimersByTimeAsync(THINKING_TONE_MIN_SILENCE_MS - 1);
    expect(engine.play).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(engine.play).toHaveBeenCalled();
  });

  it("does not restart the thinking tone from local detection jitter while waiting", async () => {
    const adapter = createSessionAdapter();
    let resolvePlay!: (duration: number) => void;
    const engine = createAudioEngineMock();
    vi.mocked(engine.play).mockImplementation(
      () =>
        new Promise<number>((resolve) => {
          resolvePlay = resolve;
        }),
    );
    const { runtime } = createRuntime({ engine });
    runtime.registerSession(adapter);

    await runtime.startVoice("server-1", "agent-1");
    runtime.onTurnEvent("server-1", "agent-1", "turn_started");

    expect(runtime.getSnapshot().phase).toBe("waiting");
    await vi.advanceTimersByTimeAsync(THINKING_TONE_MIN_SILENCE_MS);
    expect(engine.play).toHaveBeenCalledTimes(1);
    vi.mocked(engine.stop).mockClear();
    vi.mocked(engine.clearQueue).mockClear();

    runtime.handleCaptureVolume(REALTIME_VOICE_VAD_CONFIG.volumeThreshold + 0.05);
    runtime.handleCaptureVolume(0);

    expect(engine.stop).not.toHaveBeenCalled();
    expect(engine.clearQueue).not.toHaveBeenCalled();
    expect(engine.play).toHaveBeenCalledTimes(1);

    runtime.onServerSpeechStateChanged("server-1", true);

    expect(engine.stop).not.toHaveBeenCalled();
    expect(engine.clearQueue).not.toHaveBeenCalled();
    expect(vi.mocked(engine.play).mock.calls[0][1]?.aborted).toBe(true);

    resolvePlay(0.1);
  });

  it("does not play the thinking tone in the gap between two segments of one reply", async () => {
    const adapter = createSessionAdapter();
    const engine = createAudioEngineMock();
    const played: string[] = [];
    vi.mocked(engine.play).mockImplementation(async (source: { type: string }) => {
      played.push(source.type);
      return 0.1;
    });
    const { runtime } = createRuntime({ engine });
    runtime.registerSession(adapter);

    await runtime.startVoice("server-1", "agent-1");
    runtime.onTurnEvent("server-1", "agent-1", "turn_started");

    runtime.handleAudioOutput(
      "server-1",
      createAudioPayload({
        id: "seg-1-chunk-0",
        groupId: "seg-1",
        chunkIndex: 0,
        isLastChunk: true,
      }),
    );
    await vi.waitFor(() => {
      expect(runtime.getSnapshot().phase).toBe("waiting");
    });

    await vi.advanceTimersByTimeAsync(400);

    runtime.handleAudioOutput(
      "server-1",
      createAudioPayload({
        id: "seg-2-chunk-0",
        groupId: "seg-2",
        chunkIndex: 0,
        isLastChunk: true,
      }),
    );
    await vi.waitFor(() => {
      expect(played).toContain(SEGMENT_MIME_TYPE);
    });

    const replyStart = played.indexOf(SEGMENT_MIME_TYPE);
    expect(replyStart).toBeGreaterThanOrEqual(0);
    expect(played.slice(replyStart).filter((type) => type === CUE_MIME_TYPE)).toEqual([]);
  });

  it("returns to listening after assistant playback once the turn is complete", async () => {
    const adapter = createSessionAdapter();
    const { runtime, engine } = createRuntime();
    runtime.registerSession(adapter);

    await runtime.startVoice("server-1", "agent-1");
    runtime.onTurnEvent("server-1", "agent-1", "turn_started");
    await vi.advanceTimersByTimeAsync(THINKING_TONE_MIN_SILENCE_MS);
    runtime.onAssistantAudioStarted("server-1");
    runtime.onTurnEvent("server-1", "agent-1", "turn_completed");
    runtime.onAssistantAudioFinished("server-1");

    expect(runtime.getSnapshot().phase).toBe("listening");
    expect(engine.play).toHaveBeenCalled();
  });

  it("keeps local volume alone non-authoritative for playback interruption", async () => {
    const adapter = createSessionAdapter();
    const { runtime, engine } = createRuntime();
    runtime.registerSession(adapter);

    await runtime.startVoice("server-1", "agent-1");
    runtime.onTurnEvent("server-1", "agent-1", "turn_started");
    runtime.onAssistantAudioStarted("server-1");
    vi.mocked(engine.stop).mockClear();
    vi.mocked(engine.clearQueue).mockClear();

    runtime.handleCaptureVolume(0.5);
    expect(runtime.getTelemetrySnapshot().isSpeaking).toBe(false);
    expect(adapter.abortRequest).not.toHaveBeenCalled();
    expect(runtime.getSnapshot().phase).toBe("playing");
  });

  it("keeps the meter white state driven by server speech detection", async () => {
    const adapter = createSessionAdapter();
    const { runtime } = createRuntime();
    runtime.registerSession(adapter);

    await runtime.startVoice("server-1", "agent-1");
    runtime.handleCaptureVolume(0.7);

    expect(runtime.getTelemetrySnapshot()).toMatchObject({
      volume: expect.any(Number),
      isSpeaking: false,
    });

    runtime.onServerSpeechStateChanged("server-1", true);
    expect(runtime.getTelemetrySnapshot().isSpeaking).toBe(true);

    runtime.onServerSpeechStateChanged("server-1", false);
    expect(runtime.getTelemetrySnapshot().isSpeaking).toBe(false);
  });

  it("stops assistant playback immediately when server speech starts", async () => {
    const adapter = createSessionAdapter();
    const { runtime, engine } = createRuntime();
    runtime.registerSession(adapter);

    await runtime.startVoice("server-1", "agent-1");
    runtime.onAssistantAudioStarted("server-1");

    runtime.onServerSpeechStateChanged("server-1", true);

    expect(engine.stop).toHaveBeenCalled();
    expect(engine.clearQueue).toHaveBeenCalled();
    expect(adapter.setAssistantAudioPlaying).toHaveBeenCalledWith(false);
    expect(runtime.getTelemetrySnapshot().isSpeaking).toBe(true);
  });

  it("drops queued voice chunks that arrive after server speech interrupts playback", async () => {
    const adapter = createSessionAdapter();
    const { runtime, engine } = createRuntime();
    runtime.registerSession(adapter);

    await runtime.startVoice("server-1", "agent-1");
    runtime.onTurnEvent("server-1", "agent-1", "turn_started");
    vi.mocked(engine.play).mockClear();

    runtime.handleAudioOutput(
      "server-1",
      createAudioPayload({
        id: "chunk-0",
        groupId: "group-1",
        chunkIndex: 0,
        isLastChunk: false,
      }),
    );
    await vi.waitFor(() => {
      expect(engine.play).toHaveBeenCalledTimes(1);
    });

    runtime.onServerSpeechStateChanged("server-1", true);
    runtime.handleAudioOutput(
      "server-1",
      createAudioPayload({
        id: "chunk-1",
        groupId: "group-1",
        chunkIndex: 1,
        isLastChunk: true,
      }),
    );

    expect(engine.stop).toHaveBeenCalled();
    expect(engine.clearQueue).toHaveBeenCalled();
    expect(vi.mocked(adapter.audioPlayed).mock.calls.flat()).not.toContain("chunk-1");
  });

  it("keeps the composer in voice mode until cleanup completes", async () => {
    const { runtime } = createRuntime();
    runtime.registerSession(createSessionAdapter());
    await runtime.startVoice("server-1", "agent-1");

    const stopping = runtime.stopVoice();
    expect(runtime.isVoiceModeForAgent("server-1", "agent-1")).toBe(true);
    await stopping;
    expect(runtime.isVoiceModeForAgent("server-1", "agent-1")).toBe(false);
  });

  it("clears speech telemetry as soon as shutdown begins", async () => {
    const { runtime } = createRuntime();
    runtime.registerSession(createSessionAdapter());
    await runtime.startVoice("server-1", "agent-1");
    runtime.onServerSpeechStateChanged("server-1", true);

    const stopping = runtime.stopVoice();
    runtime.onServerSpeechStateChanged("server-1", false);
    runtime.handleCaptureVolume(0.7);
    expect(runtime.getTelemetrySnapshot()).toMatchObject({
      isSpeaking: false,
      segmentDuration: 0,
      volume: 0,
    });
    await stopping;
  });

  it("ignores reconnect completion during shutdown", async () => {
    const { runtime } = createRuntime();
    const adapter = createSessionAdapter();
    runtime.registerSession(adapter);
    await runtime.startVoice("server-1", "agent-1");
    const reconnect = Promise.withResolvers<void>();
    const disable = Promise.withResolvers<void>();
    adapter.setVoiceMode = (enabled) => (enabled ? reconnect.promise : disable.promise);
    runtime.updateSessionConnection("server-1", false);
    runtime.updateSessionConnection("server-1", true);

    const stopping = runtime.stopVoice();
    reconnect.resolve();
    await vi.advanceTimersByTimeAsync(0);
    runtime.handleCapturePcm(new Uint8Array(32));
    expect(adapter.sendVoiceAudioChunk).not.toHaveBeenCalled();
    expect(runtime.getSnapshot().isVoiceSwitching).toBe(true);
    disable.resolve();
    await stopping;
  });

  it("acknowledges audio without playing it during shutdown", async () => {
    const { runtime, engine } = createRuntime();
    const adapter = createSessionAdapter();
    runtime.registerSession(adapter);
    await runtime.startVoice("server-1", "agent-1");

    const stopping = runtime.stopVoice();
    runtime.handleAudioOutput(
      "server-1",
      createAudioPayload({
        id: "late",
        groupId: "group",
        chunkIndex: 0,
        isLastChunk: false,
      }),
    );
    await stopping;
    expect(adapter.audioPlayed).toHaveBeenCalledWith("late");
    expect(engine.play).not.toHaveBeenCalled();

    await runtime.startVoice("server-1", "agent-1");
    runtime.handleAudioOutput(
      "server-1",
      createAudioPayload({
        id: "next",
        groupId: "next",
        chunkIndex: 0,
        isLastChunk: true,
      }),
    );
    await vi.waitFor(() => expect(adapter.audioPlayed).toHaveBeenCalledWith("next"));
  });

  it("keeps the thinking tone silent when events arrive during shutdown", async () => {
    const { runtime, engine } = createRuntime();
    runtime.registerSession(createSessionAdapter());
    await runtime.startVoice("server-1", "agent-1");

    const stopping = runtime.stopVoice();
    runtime.onTranscriptionResult("server-1", "hello");
    runtime.onTurnEvent("server-1", "agent-1", "turn_started");
    await stopping;

    expect(runtime.getSnapshot().phase).toBe("disabled");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(engine.play).not.toHaveBeenCalled();
  });

  it("authoritatively stops and suppresses later voice audio", async () => {
    const adapter = createSessionAdapter();
    const { runtime, engine } = createRuntime();
    runtime.registerSession(adapter);

    await runtime.startVoice("server-1", "agent-1");
    await runtime.stopVoice();

    expect(adapter.setVoiceMode).toHaveBeenLastCalledWith(false);
    expect(engine.stopCapture).toHaveBeenCalled();
    expect(runtime.getSnapshot().phase).toBe("disabled");
    expect(runtime.shouldPlayVoiceAudio("server-1")).toBe(false);
  });

  it("releases the microphone and wake lock when the daemon rejects stopping voice mode", async () => {
    const adapter = createSessionAdapter();
    const { runtime, engine, deactivateKeepAwake } = createRuntime();
    runtime.registerSession(adapter);

    await runtime.startVoice("server-1", "agent-1");
    vi.mocked(adapter.setVoiceMode).mockRejectedValue(new Error("socket closed"));

    await expect(runtime.stopVoice()).rejects.toThrow("socket closed");

    expect(engine.stopCapture).toHaveBeenCalled();
    expect(deactivateKeepAwake).toHaveBeenCalled();
    expect(runtime.getSnapshot().phase).toBe("disabled");
  });

  it("rolls daemon voice mode back when capture fails after enabling it", async () => {
    const adapter = createSessionAdapter();
    const engine = createAudioEngineMock();
    vi.mocked(engine.startCapture).mockRejectedValue(new Error("audio focus unavailable"));
    const { runtime } = createRuntime({ engine });
    runtime.registerSession(adapter);

    await expect(runtime.startVoice("server-1", "agent-1")).rejects.toThrow(
      "audio focus unavailable",
    );

    expect(adapter.setVoiceMode).toHaveBeenNthCalledWith(1, true, "agent-1");
    expect(adapter.setVoiceMode).toHaveBeenNthCalledWith(2, false);
    expect(runtime.getSnapshot().phase).toBe("disabled");
  });

  it("returns an explicit not-ready error when the adapter is missing", async () => {
    const { runtime } = createRuntime();
    await expect(runtime.startVoice("server-1", "agent-1")).rejects.toThrow(
      "Voice runtime is not ready for host server-1",
    );
  });

  it("resyncs voice mode after connection recovers", async () => {
    const adapter = createSessionAdapter();
    const { runtime } = createRuntime();
    runtime.registerSession(adapter);

    await runtime.startVoice("server-1", "agent-1");
    vi.mocked(adapter.setVoiceMode).mockClear();

    runtime.updateSessionConnection("server-1", false);
    runtime.updateSessionConnection("server-1", true);
    await Promise.resolve();

    expect(adapter.setVoiceMode).toHaveBeenCalledWith(true, "agent-1");
  });

  it("does not emit when the snapshot is unchanged", async () => {
    const adapter = createSessionAdapter();
    const { runtime } = createRuntime();
    runtime.registerSession(adapter);
    await runtime.startVoice("server-1", "agent-1");

    const listener = vi.fn();
    const unsubscribe = runtime.subscribe(listener);

    runtime.handleCaptureVolume(0);
    runtime.handleCaptureVolume(0);

    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });

  describe("managed voice allowance", () => {
    function managedInfo(allowed: boolean): DaemonServerInfo {
      return {
        ...createServerInfo(),
        capabilities: {
          ...createServerInfo().capabilities,
          ambleVoice: {
            version: 1,
            code: allowed ? "ready" : "VOICE_QUOTA_EXHAUSTED",
            usage: {
              tier: "guest",
              remainingMs: allowed ? 300000 : 0,
              allowed,
              expiresAt: new Date(Date.now() + 90000).toISOString(),
              resetAt: new Date(Date.now() + 3600000).toISOString(),
              maxAudioMs: 120000,
            },
          },
        },
      };
    }

    it("pauses new input when the host reports a spent allowance", async () => {
      let info = managedInfo(true);
      const adapter = createSessionAdapter();
      const { runtime, engine } = createRuntime({ getServerInfo: () => info });
      runtime.registerSession(adapter);
      await runtime.startVoice("server-1", "agent-1");

      info = managedInfo(false);
      runtime.refreshAccess();

      expect(engine.stopCapture).toHaveBeenCalled();
      expect(runtime.getSnapshot()).toMatchObject({ isVoiceMode: true, isMuted: true });
      // Capture frames that still arrive are not uploaded.
      runtime.handleCapturePcm(new Uint8Array(3200));
      expect(adapter.sendVoiceAudioChunk).not.toHaveBeenCalled();
    });

    it.each(["free", "pro"] as const)(
      "sends nothing to a host on %s account voice",
      async (tier) => {
        let info = managedInfo(true);
        const adapter = createSessionAdapter();
        const { runtime } = createRuntime({ getServerInfo: () => info });
        runtime.registerSession(adapter);
        await runtime.startVoice("server-1", "agent-1");

        const usage = {
          tier,
          remainingMs: tier === "pro" ? null : 300000,
          allowed: true,
          expiresAt: new Date(Date.now() + 90000).toISOString(),
          resetAt: new Date(Date.now() + 3600000).toISOString(),
          maxAudioMs: 120000 as const,
        };
        info = {
          ...info,
          capabilities: { ...info.capabilities, ambleVoice: { version: 1, code: "ready", usage } },
        };
        runtime.handleCapturePcm(new Uint8Array(3200));
        expect(adapter.sendVoiceAudioChunk).not.toHaveBeenCalled();

        await runtime.stopVoice();
        await expect(runtime.startVoice("server-1", "agent-1")).rejects.toThrow(/no longer offers/);
      },
    );

    it("leaves a host that advertises no managed allowance alone", async () => {
      const adapter = createSessionAdapter();
      const { runtime, engine } = createRuntime();
      runtime.registerSession(adapter);
      await runtime.startVoice("server-1", "agent-1");

      runtime.refreshAccess();

      expect(engine.stopCapture).not.toHaveBeenCalled();
      expect(runtime.getSnapshot().isMuted).toBe(false);
    });
  });

  describe("third-party AI permission", () => {
    function info(tier: "guest" | "free" | "pro"): DaemonServerInfo {
      return {
        ...createServerInfo(),
        capabilities: {
          ...createServerInfo().capabilities,
          ambleVoice: {
            version: 1,
            code: "ready",
            usage: {
              tier,
              remainingMs: tier === "pro" ? null : 300000,
              allowed: true,
              expiresAt: new Date(Date.now() + 90000).toISOString(),
              resetAt: new Date(Date.now() + 3600000).toISOString(),
              maxAudioMs: 120000,
            },
          },
        },
      };
    }
    function setup(tier: "guest" | "free" | "pro", allowed: boolean) {
      const state = { info: info(tier), allowed };
      const adapter = createSessionAdapter();
      const { runtime, engine } = createRuntime({
        getServerInfo: () => state.info,
        isThirdPartyAiAllowed: () => state.allowed,
      });
      runtime.registerSession(adapter);
      return { state, adapter, runtime, engine };
    }
    const speak = (runtime: ReturnType<typeof setup>["runtime"]) =>
      runtime.handleCapturePcm(new Uint8Array(3200));

    // Hosted voice is gone: an older computer still on account voice gets no audio at all,
    // whether or not the person ever allowed third-party AI.
    it.each([
      ["free", false],
      ["free", true],
      ["pro", false],
      ["pro", true],
    ] as const)("sends nothing to %s account voice (switch %s)", async (tier, allowed) => {
      const { adapter, runtime, engine } = setup(tier, allowed);
      await expect(runtime.startVoice("server-1", "agent-1")).rejects.toThrow(/no longer offers/);
      expect(adapter.setVoiceMode).not.toHaveBeenCalled();
      expect(engine.startCapture).not.toHaveBeenCalled();
      speak(runtime);
      expect(adapter.sendVoiceAudioChunk).not.toHaveBeenCalled();
    });

    it("runs on the computer's own speech model with the switch off", async () => {
      const { adapter, runtime } = setup("guest", false);
      await runtime.startVoice("server-1", "agent-1");
      speak(runtime);
      expect(adapter.sendVoiceAudioChunk).toHaveBeenCalledTimes(1);
    });

    it("keeps a call on the computer's own model when the switch is turned off", async () => {
      const { state, adapter, runtime } = setup("guest", true);
      await runtime.startVoice("server-1", "agent-1");
      state.allowed = false;
      speak(runtime);
      expect(adapter.sendVoiceAudioChunk).toHaveBeenCalledTimes(1);
    });

    it("ends a local call when the computer changes to account voice", async () => {
      const { state, adapter, runtime } = setup("guest", false);
      await runtime.startVoice("server-1", "agent-1");
      state.info = info("free");
      runtime.refreshAccess();
      speak(runtime);
      expect(adapter.sendVoiceAudioChunk).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(0);
      expect(runtime.getSnapshot().phase).toBe("disabled");
    });

    it("sends no audio after reconnecting to a computer now on account voice", async () => {
      const { state, adapter, runtime, engine } = setup("guest", true);
      await runtime.startVoice("server-1", "agent-1");
      runtime.updateSessionConnection("server-1", false);
      state.info = info("free");
      runtime.updateSessionConnection("server-1", true);
      await vi.advanceTimersByTimeAsync(0);
      speak(runtime);
      expect(adapter.sendVoiceAudioChunk).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(0);
      expect(engine.stopCapture).toHaveBeenCalled();
      expect(runtime.getSnapshot().isMuted).toBe(true);
    });
  });
});
