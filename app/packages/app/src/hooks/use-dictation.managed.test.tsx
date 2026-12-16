import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDictation } from "./use-dictation";
import type { UseDictationOptions, UseDictationResult } from "./use-dictation.shared";

type Mock = ReturnType<typeof vi.fn>;
interface VoiceFixture {
  state: { sessions: Record<string, { serverInfo: unknown }> };
  listeners: Set<() => void>;
  sender: Record<string, Mock>;
  audio: { start: Mock; stop: Mock; volume: number };
  callbacks: { onPcmSegment: (pcm: string) => void };
  consentAllowed: boolean;
  consentListeners: Set<() => void>;
}

const fixture = vi.hoisted(
  (): VoiceFixture => ({
    state: { sessions: {} },
    listeners: new Set<() => void>(),
    sender: {},
    audio: { start: vi.fn(), stop: vi.fn(), volume: 0 },
    callbacks: { onPcmSegment: () => {} },
    consentAllowed: true,
    consentListeners: new Set(),
  }),
);
vi.mock("@/stores/session-store", () => ({
  useSessionStore: Object.assign(() => null, {
    getState: () => fixture.state,
    subscribe: (listener: () => void) => {
      fixture.listeners.add(listener);
      return () => fixture.listeners.delete(listener);
    },
  }),
}));
vi.mock("@/dictation/dictation-stream-sender", () => ({
  DictationStreamSender: function () {
    return fixture.sender;
  },
}));
vi.mock("@/hooks/use-dictation-audio-source", () => ({
  useDictationAudioSource: (callbacks: VoiceFixture["callbacks"]) => {
    fixture.callbacks = callbacks;
    return fixture.audio;
  },
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/i18n/i18next", () => ({ i18n: { t: (key: string) => key } }));
vi.mock("@/features/safety/third-party-ai-consent", () => ({
  isThirdPartyAiAllowed: () => fixture.consentAllowed,
  DICTATION_THIRD_PARTY_AI_MESSAGE: "Consent required",
  useThirdPartyAiConsent: {
    subscribe: (listener: () => void) => {
      fixture.consentListeners.add(listener);
      return () => fixture.consentListeners.delete(listener);
    },
  },
}));

function access(remainingMs = 300000, tier: "free" | "guest" = "free") {
  return {
    capabilities: {
      ambleVoice: {
        version: 1,
        code: remainingMs > 0 ? "ready" : "VOICE_QUOTA_EXHAUSTED",
        usage: {
          tier,
          remainingMs,
          allowed: remainingMs > 0,
          maxAudioMs: 120000,
          expiresAt: new Date(Date.now() + 90000).toISOString(),
          resetAt: new Date(Math.floor(Date.now() / 86400000) * 86400000 + 86400000).toISOString(),
        },
      },
    },
  };
}
let cleanup: () => void;
let switchHost: () => void;
let api: UseDictationResult;
let transcript: ReturnType<typeof vi.fn<UseDictationOptions["onTranscript"]>>;
let client: ReturnType<typeof makeClient>;
let errors: ReturnType<typeof vi.fn<NonNullable<UseDictationOptions["onError"]>>>;
function makeClient() {
  const listeners = new Set<(next: { status: string }) => void>();
  const partials = new Set<(message: unknown) => void>();
  return {
    isConnected: true,
    on: (_type: string, listener: (message: unknown) => void) => {
      partials.add(listener);
      return () => partials.delete(listener);
    },
    partial(text: string) {
      for (const listener of partials)
        listener({ type: "dictation_stream_partial", payload: { dictationId: "dictation", text } });
    },
    setConnected(connected: boolean) {
      this.isConnected = connected;
      for (const listener of listeners)
        listener({ status: connected ? "connected" : "disconnected" });
    },
    subscribeConnectionStatus: (listener: (next: { status: string }) => void) => {
      listeners.add(listener);
      listener({ status: "connected" });
      return () => listeners.delete(listener);
    },
  };
}
beforeEach(() => {
  const dom = new JSDOM("<html><body></body></html>", { url: "https://fixture.test" });
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("navigator", dom.window.navigator);
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.state = { sessions: { host: { serverInfo: access() } } };
  fixture.listeners.clear();
  fixture.consentAllowed = true;
  fixture.consentListeners.clear();
  fixture.sender = {
    setClient: vi.fn(),
    clearAll: vi.fn(),
    cancel: vi.fn(),
    dispose: vi.fn(),
    restartStream: vi.fn().mockResolvedValue(undefined),
    hasSegments: vi.fn().mockReturnValue(false),
    enqueueSegment: vi.fn(),
    getDictationId: vi.fn().mockReturnValue("dictation"),
    getFinalSeq: vi.fn().mockReturnValue(0),
    resetStreamForReplay: vi.fn(),
    finish: vi.fn().mockResolvedValue({ text: "accepted words" }),
  };
  fixture.audio = {
    start: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    volume: 0,
  };
  transcript = vi.fn();
  errors = vi.fn();
  client = makeClient();
  function Harness({ serverId = "host", hostClient = client }) {
    api = useDictation({
      serverId,
      client: hostClient as unknown as UseDictationOptions["client"],
      onTranscript: transcript,
      onError: errors,
    });
    return null;
  }
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(<Harness />));
  const otherClient = makeClient();
  switchHost = () => {
    fixture.state.sessions.other = { serverInfo: access() };
    act(() => root.render(<Harness serverId="other" hostClient={otherClient} />));
  };
  cleanup = () => {
    act(() => root.unmount());
    dom.window.close();
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
async function change(value: unknown) {
  await act(async () => {
    fixture.state.sessions.host.serverInfo = value;
    for (const listener of fixture.listeners) listener();
  });
}
describe("dictation managed access", () => {
  it("retains a verification-rejected recording for explicit retry after the human check", async () => {
    fixture.sender.hasSegments.mockReturnValue(true);
    fixture.sender.finish.mockRejectedValueOnce(new Error("VOICE_VERIFICATION_REQUIRED"));
    await act(async () => api.startDictation());
    const clearedBeforeFailure = fixture.sender.clearAll.mock.calls.length;
    act(() => fixture.callbacks.onPcmSegment("retained verification pcm"));
    await act(async () => api.confirmDictation());
    expect(api.status).toBe("failed");
    expect(api.error).toContain("Settings > Account");
    expect(api.error).toContain("allowance is unchanged");
    expect(fixture.sender.clearAll).toHaveBeenCalledTimes(clearedBeforeFailure);
    fixture.sender.finish.mockResolvedValueOnce({ text: "verified recording" });
    await act(async () => api.retryFailedDictation());
    expect(transcript).toHaveBeenCalledWith("verified recording", expect.anything());
  });
  it("drops the previous host's draining PCM and blocks restart until stop completes", async () => {
    await act(async () => api.startDictation());
    let stopped!: () => void;
    fixture.audio.stop.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          stopped = resolve;
        }),
    );
    switchHost();
    expect(api.isRecording).toBe(false);
    await act(async () => api.startDictation());
    expect(fixture.audio.start).toHaveBeenCalledTimes(1);
    act(() => fixture.callbacks.onPcmSegment("old host tail"));
    expect(fixture.sender.enqueueSegment).not.toHaveBeenCalled();
    await act(async () => stopped());
    await act(async () => api.startDictation());
    expect(fixture.audio.start).toHaveBeenCalledTimes(2);
    act(() => fixture.callbacks.onPcmSegment("new host speech"));
    expect(fixture.sender.enqueueSegment).toHaveBeenCalledWith("new host speech");
  });
  it("does not request microphone permission on a legacy or exhausted host", async () => {
    await change({});
    await act(async () => api.startDictation());
    await change(access(0));
    await act(async () => api.startDictation());
    expect(fixture.audio.start).not.toHaveBeenCalled();
  });
  it("checks again after microphone permission resolves and stops a revoked start", async () => {
    let grant!: () => void;
    fixture.audio.start.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          grant = resolve;
        }),
    );
    let started!: Promise<void>;
    act(() => {
      started = api.startDictation();
    });
    await change({});
    await act(async () => {
      grant();
      await started;
    });
    expect(fixture.audio.stop).toHaveBeenCalled();
    expect(fixture.sender.restartStream).not.toHaveBeenCalled();
    expect(api.isRecording).toBe(false);
  });
  it("stops capture and clears queued audio immediately on access loss", async () => {
    await act(async () => api.startDictation());
    act(() => fixture.callbacks.onPcmSegment("synthetic pcm"));
    expect(fixture.sender.enqueueSegment).toHaveBeenCalledTimes(1);
    await change({});
    act(() => fixture.callbacks.onPcmSegment("late pcm"));
    expect(fixture.sender.enqueueSegment).toHaveBeenCalledTimes(1);
    expect(fixture.audio.stop).toHaveBeenCalled();
    expect(fixture.sender.cancel).toHaveBeenCalled();
    expect(fixture.sender.clearAll).toHaveBeenCalled();
  });
  it("finalizes the last accepted Free transcript when quota becomes exhausted", async () => {
    await act(async () => api.startDictation());
    await change(access(0));
    expect(fixture.audio.stop).toHaveBeenCalled();
    expect(transcript).toHaveBeenCalledWith("accepted words", expect.anything());
  });
  it("does not replay a buffered failure without fresh access", async () => {
    fixture.sender.hasSegments.mockReturnValue(true);
    await change(access(0));
    await act(async () => api.retryFailedDictation());
    expect(fixture.sender.resetStreamForReplay).not.toHaveBeenCalled();
    expect(fixture.sender.finish).not.toHaveBeenCalled();
  });
  it("suppresses a retry result that arrives after revocation", async () => {
    fixture.sender.hasSegments.mockReturnValue(true);
    let finish!: (value: { text: string }) => void;
    fixture.sender.finish.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    let retry!: Promise<void>;
    act(() => {
      retry = api.retryFailedDictation();
    });
    await change({});
    await act(async () => {
      finish({ text: "late" });
      await retry;
    });
    expect(transcript).not.toHaveBeenCalled();
  });
});

describe("dictation reconnect preservation", () => {
  async function start() {
    await act(async () => api.startDictation());
    fixture.sender.hasSegments.mockReturnValue(true);
    fixture.sender.clearAll.mockClear();
    act(() => fixture.callbacks.onPcmSegment("before outage"));
  }
  async function connect(connected: boolean) {
    await act(async () => client.setConnected(connected));
  }
  function confirm() {
    let pending!: Promise<void>;
    act(() => {
      pending = api.confirmDictation();
    });
    return { pending };
  }

  it("retains partial words and captures speech throughout an outage without sending it", async () => {
    await start();
    act(() => client.partial("words already spoken"));
    await connect(false);
    act(() => fixture.callbacks.onPcmSegment("during outage"));
    expect(api.isRecording).toBe(true);
    expect(api.partialTranscript).toBe("words already spoken");
    expect(fixture.audio.stop).not.toHaveBeenCalled();
    expect(fixture.sender.cancel).not.toHaveBeenCalled();
    expect(fixture.sender.clearAll).not.toHaveBeenCalled();
    expect(fixture.sender.enqueueSegment).toHaveBeenLastCalledWith("during outage");
    await connect(true);
    act(() => fixture.callbacks.onPcmSegment("awaiting fresh access"));
    expect(fixture.sender.enqueueSegment).toHaveBeenLastCalledWith("awaiting fresh access");
    fixture.sender.getDictationId.mockReturnValue(null);
    await change(access());
    expect(fixture.sender.restartStream).toHaveBeenCalledTimes(2);
    act(() => fixture.callbacks.onPcmSegment("after reconnect"));
    expect(fixture.sender.enqueueSegment).toHaveBeenLastCalledWith("after reconnect");
    await act(async () => api.confirmDictation());
    expect(transcript).toHaveBeenCalledTimes(1);
  });

  it("automatically finishes an offline confirmation once fresh host access arrives", async () => {
    await start();
    await connect(false);
    const { pending } = confirm();
    await act(async () => {});
    expect(api.status).toBe("waiting");
    expect(api.isProcessing).toBe(true);
    expect(api.isRecording).toBe(false);
    expect(fixture.sender.finish).not.toHaveBeenCalled();
    await connect(true);
    expect(fixture.sender.finish).not.toHaveBeenCalled();
    await change(access());
    await act(async () => pending);
    await connect(true);
    expect(fixture.sender.finish).toHaveBeenCalledTimes(1);
    expect(transcript).toHaveBeenCalledExactlyOnceWith("accepted words", expect.anything());
    expect(api.status).toBe("idle");
  });

  it("preserves audio when cached voice access expires during a long outage", async () => {
    await start();
    await connect(false);
    const expired = access();
    expired.capabilities.ambleVoice.usage.expiresAt = new Date(Date.now() - 1).toISOString();
    await change(expired);
    act(() => fixture.callbacks.onPcmSegment("speech after expiry"));
    expect(fixture.sender.enqueueSegment).toHaveBeenLastCalledWith("speech after expiry");
    const { pending } = confirm();
    await act(async () => {});
    await connect(true);
    // The replacement snapshot is expired too; it cannot authorize an upload.
    expect(fixture.sender.finish).not.toHaveBeenCalled();
    await change(access());
    await act(async () => pending);
    expect(transcript).toHaveBeenCalledTimes(1);
  });

  it("replays a pending upload after disconnect and ignores its late old-session result", async () => {
    await start();
    let oldFinish!: (result: { text: string }) => void;
    fixture.sender.finish.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          oldFinish = resolve;
        }),
    );
    const { pending } = confirm();
    await act(async () => {});
    expect(fixture.sender.finish).toHaveBeenCalledTimes(1);
    await connect(false);
    expect(api.status).toBe("waiting");
    await connect(true);
    await change(access());
    await act(async () => pending);
    await act(async () => oldFinish({ text: "stale words" }));
    expect(fixture.sender.finish).toHaveBeenCalledTimes(2);
    expect(transcript).toHaveBeenCalledExactlyOnceWith("accepted words", expect.anything());
    expect(api.error).toBeNull();
  });

  it.each(["cancel", "host change", "reset", "unmount"])(
    "does not resume an offline submission after %s",
    async (action) => {
      await start();
      await connect(false);
      const { pending } = confirm();
      await act(async () => {});
      if (action === "cancel") await act(async () => api.cancelDictation());
      else if (action === "host change") switchHost();
      else if (action === "reset") act(() => api.reset());
      else {
        cleanup();
        cleanup = () => {};
      }
      await act(async () => pending);
      await connect(true);
      await change(access());
      expect(fixture.sender.finish).not.toHaveBeenCalled();
      expect(transcript).not.toHaveBeenCalled();
      expect(fixture.sender.clearAll).toHaveBeenCalled();
    },
  );

  it.each(["access", "consent"])(
    "never uploads retained audio after %s is revoked",
    async (kind) => {
      await start();
      await connect(false);
      const { pending } = confirm();
      await act(async () => {});
      if (kind === "consent") fixture.consentAllowed = false;
      await connect(true);
      await change(kind === "access" ? {} : access());
      await act(async () => pending);
      expect(fixture.sender.finish).not.toHaveBeenCalled();
      expect(fixture.sender.cancel).toHaveBeenCalled();
      expect(fixture.sender.clearAll).toHaveBeenCalled();
      expect(transcript).not.toHaveBeenCalled();
    },
  );

  it("keeps explicit Retry for an actual host rejection", async () => {
    await start();
    fixture.sender.finish.mockRejectedValueOnce(new Error("VOICE_QUOTA_EXHAUSTED"));
    await act(async () => api.confirmDictation());
    expect(api.status).toBe("failed");
    expect(api.error).toBe("VOICE_QUOTA_EXHAUSTED");
    expect(fixture.sender.clearAll).not.toHaveBeenCalled();
    await act(async () => api.retryFailedDictation());
    expect(transcript).toHaveBeenCalledTimes(1);
  });

  it("cannot start a new microphone capture while disconnected", async () => {
    await connect(false);
    await act(async () => api.startDictation());
    expect(fixture.audio.start).not.toHaveBeenCalled();
  });

  it("cancels retained audio immediately when consent is withdrawn while offline", async () => {
    await start();
    await connect(false);
    const { pending } = confirm();
    await act(async () => {});
    await act(async () => {
      fixture.consentAllowed = false;
      for (const listener of fixture.consentListeners) listener();
      await pending;
    });
    expect(api.status).toBe("idle");
    expect(fixture.sender.clearAll).toHaveBeenCalled();
    expect(fixture.sender.finish).not.toHaveBeenCalled();
  });

  it("reports a microphone failure even when the connection also drops", async () => {
    fixture.audio.start.mockImplementationOnce(async () => {
      client.setConnected(false);
      throw new Error("Microphone unavailable");
    });
    await act(async () => api.startDictation());
    expect(api.status).toBe("idle");
    expect(api.startError).toBe("startFailed");
    expect(api.isRecording).toBe(false);
  });
});

describe("dictation start that cannot record", () => {
  async function press() {
    await act(async () => api.startDictation());
  }

  it("says to turn on third-party AI instead of ignoring the microphone", async () => {
    fixture.consentAllowed = false;
    await press();
    expect(fixture.audio.start).not.toHaveBeenCalled();
    expect(errors).toHaveBeenCalledWith(expect.objectContaining({ message: "Consent required" }));
  });

  // The reported bug: an iPhone with the Groq switch off, paired with a computer that transcribes
  // on its own speech model (a `guest` allowance). No audio leaves for a third party.
  it("records on the computer's own speech model with third-party AI off", async () => {
    fixture.consentAllowed = false;
    await change(access(300000, "guest"));
    await press();
    expect(errors).not.toHaveBeenCalled();
    expect(fixture.audio.start).toHaveBeenCalledTimes(1);
    act(() => fixture.callbacks.onPcmSegment("local speech"));
    expect(fixture.sender.enqueueSegment).toHaveBeenCalledWith("local speech");
    await act(async () => api.confirmDictation());
    expect(transcript).toHaveBeenCalledWith("accepted words", expect.anything());
  });

  it("names the voice problem, not third-party AI, when the computer has no voice", async () => {
    fixture.consentAllowed = false;
    await change({ capabilities: {} });
    await press();
    expect(errors).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("Voice is unavailable") }),
    );
  });

  it("stops a local recording when the computer switches to Groq and the switch is off", async () => {
    fixture.consentAllowed = false;
    await change(access(300000, "guest"));
    await press();
    fixture.sender.clearAll.mockClear();
    await change(access());
    act(() => fixture.callbacks.onPcmSegment("after the switch"));
    expect(fixture.sender.enqueueSegment).not.toHaveBeenCalled();
    expect(fixture.audio.stop).toHaveBeenCalled();
    expect(fixture.sender.clearAll).toHaveBeenCalled();
    expect(fixture.sender.finish).not.toHaveBeenCalled();
  });

  it.each(["guest", "free"] as const)(
    "after an outage, resumes a local recording only if the computer still reports %s",
    async (tier) => {
      fixture.consentAllowed = false;
      await change(access(300000, "guest"));
      await press();
      fixture.sender.hasSegments.mockReturnValue(true);
      await act(async () => client.setConnected(false));
      await change({});
      act(() => fixture.callbacks.onPcmSegment("during outage"));
      expect(api.isRecording).toBe(true);
      expect(fixture.sender.enqueueSegment).toHaveBeenLastCalledWith("during outage");
      await act(async () => client.setConnected(true));
      await change(access(300000, tier));
      if (tier === "guest") {
        await act(async () => api.confirmDictation());
        expect(transcript).toHaveBeenCalledTimes(1);
      } else {
        expect(api.isRecording).toBe(false);
        expect(fixture.sender.finish).not.toHaveBeenCalled();
        expect(transcript).not.toHaveBeenCalled();
      }
    },
  );

  it("explains a computer that has not allowed voice", async () => {
    await change({ capabilities: {} });
    await press();
    expect(fixture.audio.start).not.toHaveBeenCalled();
    expect(errors).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("Voice is unavailable") }),
    );
  });

  it("records again after a reconnect that left the computer's voice status unchanged", async () => {
    await act(async () => client.setConnected(false));
    await act(async () => client.setConnected(true));
    await press();
    expect(fixture.audio.start).toHaveBeenCalledTimes(1);
    expect(api.isRecording).toBe(true);
  });
});
