import {
  DictationStreamStartMessageSchema,
  DictationStreamChunkMessageSchema,
  DictationStreamFinishMessageSchema,
} from "@getpaseo/protocol/messages";
import { expect, type Page } from "../fixtures";
import { daemonWsRoutePattern } from "./daemon-port";
import { parseWsJsonFrame } from "./ws-frames";

/**
 * Replaces the browser microphone with an oscillator. `silent` keeps the stream
 * running at zero gain, which is what a muted or wrongly routed input delivers.
 */
export async function installSyntheticMicrophone(
  page: Page,
  options: { silent?: boolean } = {},
): Promise<void> {
  await page.addInitScript((silent: boolean) => {
    const mediaDevices = navigator.mediaDevices;
    Object.defineProperty(mediaDevices, "getUserMedia", {
      configurable: true,
      value: async () => {
        const context = new AudioContext();
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        gain.gain.value = silent ? 0 : 1;
        const destination = context.createMediaStreamDestination();
        oscillator.connect(gain);
        gain.connect(destination);
        oscillator.start();
        return destination.stream;
      },
    });
  }, options.silent ?? false);
}

export function sessionMessage(payload: string | Buffer): Record<string, unknown> | null {
  const envelope = parseWsJsonFrame<{ type?: string; message?: Record<string, unknown> }>(payload);
  return envelope?.type === "session" ? (envelope.message ?? null) : null;
}

export async function recordDictation(page: Page, observed: { waitForAudio(): Promise<void> }) {
  await page.getByRole("button", { name: "Start dictation", exact: true }).click();
  await observed.waitForAudio();
  await page.getByRole("button", { name: "Insert transcription", exact: true }).click();
}

export async function expectEmptyDictation(page: Page) {
  const message = page.getByText("No transcription was returned. Tap retry to try again.", {
    exact: true,
  });
  await expect(message).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel dictation" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry dictation" })).toBeVisible();
}

export async function retryDictation(page: Page) {
  await page.getByRole("button", { name: "Retry dictation", exact: true }).click();
}

export async function discardDictation(page: Page) {
  await page.getByRole("button", { name: "Cancel dictation", exact: true }).click();
}

/**
 * Voice input needs a speech model on the computer itself, which test machines do not download.
 * The page is told one is ready and this stands in for the host's dictation replies: a silent
 * recording finishes empty and any other one fails. It keeps what each recording sent. The host's
 * own handling of silence is covered by dictation-stream-manager.test.ts.
 */
export async function standInForHostDictation(page: Page, { silent }: { silent: boolean }) {
  const streams = new Map<string, { audio: Map<number, string>; finalSeq: number }>();
  const recordings: Array<{ audio: string[]; finalSeq: number; text: string }> = [];
  function requireStream(id: string) {
    const stream = streams.get(id);
    if (!stream) throw new Error("Missing dictation stream start for " + id);
    return stream;
  }
  let resolveAudio!: () => void;
  const firstChunk = new Promise<void>((resolve) => {
    resolveAudio = resolve;
  });

  await page.routeWebSocket(daemonWsRoutePattern(), (ws) => {
    const host = ws.connectToServer();
    const reply = (message: Record<string, unknown>) =>
      ws.send(JSON.stringify({ type: "session", message }));
    ws.onMessage((raw) => {
      const request = sessionMessage(raw);
      if (request?.type === "dictation_stream_start") {
        const { dictationId } = DictationStreamStartMessageSchema.parse(request);
        streams.set(dictationId, { audio: new Map(), finalSeq: -1 });
        reply({ type: "dictation_stream_ack", payload: { dictationId, ackSeq: -1 } });
      } else if (request?.type === "dictation_stream_chunk") {
        const { dictationId, seq, audio } = DictationStreamChunkMessageSchema.parse(request);
        expect(audio.length).toBeGreaterThan(0);
        requireStream(dictationId).audio.set(seq, audio);
        reply({ type: "dictation_stream_ack", payload: { dictationId, ackSeq: seq } });
        resolveAudio();
      } else if (request?.type === "dictation_stream_finish") {
        const { dictationId, finalSeq } = DictationStreamFinishMessageSchema.parse(request);
        const stream = requireStream(dictationId);
        stream.finalSeq = finalSeq;
        reply({
          type: "dictation_stream_finish_accepted",
          payload: { dictationId, timeoutMs: 5_000 },
        });
        if (!silent) {
          reply({
            type: "dictation_stream_error",
            payload: { dictationId, error: "Transcription failed", retryable: true },
          });
          return;
        }
        recordings.push({
          audio: [...stream.audio.entries()].sort(([a], [b]) => a - b).map(([, chunk]) => chunk),
          finalSeq: stream.finalSeq,
          text: "",
        });
        reply({ type: "dictation_stream_final", payload: { dictationId, text: "" } });
      } else {
        host.send(raw);
      }
    });
    host.onMessage((message) => ws.send(enableDictationCapability(message)));
  });
  return { waitForAudio: () => firstChunk, recordings };
}

export function enableDictationCapability(message: string | Buffer): string | Buffer {
  const envelope = parseWsJsonFrame<{ type?: string; message?: Record<string, unknown> }>(message);
  const payload = envelope?.message?.payload;
  if (
    envelope?.message?.type !== "status" ||
    !payload ||
    typeof payload !== "object" ||
    (payload as { status?: unknown }).status !== "server_info"
  ) {
    return message;
  }

  (payload as Record<string, unknown>).capabilities = {
    // Recording also needs the computer's own voice allowance; capabilities alone do not grant it.
    ambleVoice: {
      version: 1,
      code: "ready",
      usage: {
        tier: "guest",
        remainingMs: 300_000,
        resetAt: new Date(Date.now() + 3_600_000).toISOString(),
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        maxAudioMs: 120_000,
        allowed: true,
      },
    },
    voice: {
      dictation: { enabled: true, reason: "" },
      voice: { enabled: false, reason: "Realtime voice is disabled in this test." },
    },
  };
  return JSON.stringify(envelope);
}
