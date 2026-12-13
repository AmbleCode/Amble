// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, test } from "vitest";

import { createLiveCallProtocol } from "./protocols.js";
import type { LiveCallEvent } from "./types.js";

const instructions = "You are a test call.";

function create(provider: "gemini" | "qwen" | "grok") {
  return createLiveCallProtocol(provider, {
    provider,
    model: "",
    instructions,
    apiKey: "test-key",
  });
}

function audioEvents(events: LiveCallEvent[]): Extract<LiveCallEvent, { type: "audio" }>[] {
  return events.filter((event): event is Extract<LiveCallEvent, { type: "audio" }> => {
    return event.type === "audio";
  });
}

describe("Gemini Live", () => {
  test("the setup names the model, speaks audio, and turns on both transcripts", () => {
    const setup = JSON.parse(create("gemini").setupFrames()[0]) as {
      setup: Record<string, unknown>;
    };
    expect(setup.setup.model).toBe("models/gemini-live-2.5");
    expect(setup.setup.generationConfig).toMatchObject({ responseModalities: ["AUDIO"] });
    expect(setup.setup.inputAudioTranscription).toEqual({});
    expect(setup.setup.outputAudioTranscription).toEqual({});
    expect(setup.setup.realtimeInputConfig).toMatchObject({
      activityHandling: "START_OF_ACTIVITY_INTERRUPTS",
    });
    expect(JSON.stringify(setup)).toContain(instructions);
  });

  test("a chunk goes out as 16 kHz PCM and a photo as one video frame", () => {
    const protocol = create("gemini");
    const audio = JSON.parse(protocol.audioFrame("AAAA")) as {
      realtimeInput: { audio: { mimeType: string; data: string } };
    };
    expect(audio.realtimeInput.audio.mimeType).toBe("audio/pcm;rate=16000");
    expect(audio.realtimeInput.audio.data).toBe("AAAA");

    const [image] = protocol.imageFrames("QUJD", "image/jpeg");
    expect(JSON.parse(image)).toEqual({
      realtimeInput: { video: { mimeType: "image/jpeg", data: "QUJD" } },
    });
  });

  test("one frame can carry audio, both transcripts and the end of the turn", () => {
    const pcm = Buffer.from([1, 0, 2, 0]).toString("base64");
    const events = create("gemini").decode(
      JSON.stringify({
        serverContent: {
          modelTurn: {
            parts: [{ inlineData: { mimeType: "audio/pcm;rate=24000", data: pcm } }],
          },
          inputTranscription: { text: "hello" },
          outputTranscription: { text: "hi" },
          turnComplete: true,
        },
      }),
    );
    const audio = audioEvents(events);
    expect(audio).toHaveLength(1);
    expect(audio[0].sampleRate).toBe(24000);
    expect(audio[0].pcm16.equals(Buffer.from([1, 0, 2, 0]))).toBe(true);
    expect(events).toContainEqual({ type: "user_transcript", text: "hello" });
    expect(events).toContainEqual({ type: "bot_transcript", text: "hi" });
    expect(events).toContainEqual({ type: "turn_complete" });
  });

  test("speech interrupting the model is its own event, and unknown frames decode to none", () => {
    const protocol = create("gemini");
    expect(protocol.decode(JSON.stringify({ serverContent: { interrupted: true } }))).toEqual([
      { type: "interrupted" },
    ]);
    expect(protocol.decode(JSON.stringify({ somethingElse: {} }))).toEqual([]);
    expect(protocol.decode("not json")).toEqual([]);
  });

  test("the socket carries the key in its address and sends no headers", () => {
    const connection = create("gemini").connect();
    expect(connection.url).toContain("generativelanguage.googleapis.com");
    expect(connection.url).toContain("key=test-key");
    expect(connection.headers).toEqual({});
  });
});

describe("Qwen Live", () => {
  test("the setup asks for 16 kHz in, 24 kHz out and server turn detection", () => {
    const frame = JSON.parse(create("qwen").setupFrames()[0]) as {
      type: string;
      session: Record<string, unknown>;
    };
    expect(frame.type).toBe("session.update");
    expect(frame.session).toMatchObject({
      modalities: ["text", "audio"],
      turn_detection: { type: "server_vad" },
    });
    expect(JSON.stringify(frame)).toContain("qwen3-asr-flash-realtime");
  });

  test("a picture waits for audio, so a silent call sends a moment of it first", () => {
    const protocol = create("qwen");
    const frames = protocol.imageFrames("QUJD", "image/jpeg");
    expect(frames).toHaveLength(2);
    expect(JSON.parse(frames[0])).toMatchObject({ type: "input_audio_buffer.append" });
    expect(JSON.parse(frames[1])).toEqual({ type: "input_image_buffer.append", image: "QUJD" });

    const afterAudio = create("qwen");
    afterAudio.audioFrame("AAAA");
    expect(afterAudio.imageFrames("QUJD", "image/jpeg")).toHaveLength(1);
  });

  test("audio goes out at the capture rate, without resampling", () => {
    const frame = JSON.parse(create("qwen").audioFrame("AAAA")) as {
      type: string;
      audio: string;
    };
    expect(frame).toEqual({ type: "input_audio_buffer.append", audio: "AAAA" });
  });

  test("its events map to the call's events", () => {
    const protocol = create("qwen");
    expect(protocol.decode(JSON.stringify({ type: "session.updated", session: {} }))).toEqual([
      { type: "ready" },
    ]);
    const pcm = Buffer.from([3, 0]).toString("base64");
    const audio = audioEvents(
      protocol.decode(JSON.stringify({ type: "response.audio.delta", delta: pcm })),
    );
    expect(audio[0].sampleRate).toBe(24000);
    expect(
      protocol.decode(
        JSON.stringify({
          type: "conversation.item.input_audio_transcription.completed",
          transcript: "hello",
        }),
      ),
    ).toEqual([{ type: "user_transcript", text: "hello" }]);
    expect(protocol.decode(JSON.stringify({ type: "input_audio_buffer.speech_started" }))).toEqual(
      [{ type: "interrupted" }],
    );
    expect(protocol.decode(JSON.stringify({ type: "response.done", response: {} }))).toEqual([
      { type: "turn_complete" },
    ]);
  });

  test("a quiet call sends its settings again so DashScope does not end it", () => {
    const protocol = create("qwen");
    const start = Date.now();
    expect(protocol.keepAliveFrame(start)).toBe(null);
    protocol.decode(JSON.stringify({ type: "session.updated", session: {} }));
    expect(protocol.keepAliveFrame(start + 10_000)).toBe(null);
    const keepAlive = protocol.keepAliveFrame(start + 200_000);
    expect(keepAlive).not.toBe(null);
    expect(JSON.parse(keepAlive as string).type).toBe("session.update");
  });
});

describe("Grok Live", () => {
  test("16 kHz capture is upsampled to its 24 kHz input, three samples for every two", () => {
    const protocol = create("grok");
    // 4 samples in: 5 samples (10 bytes) now, the sixth waiting for the next chunk.
    const input = Buffer.alloc(8);
    [0, 1000, 2000, 3000].forEach((value, index) => input.writeInt16LE(value, index * 2));
    const frame = JSON.parse(protocol.audioFrame(input.toString("base64"))) as {
      type: string;
      audio: string;
    };
    expect(frame.type).toBe("input_audio_buffer.append");
    const output = Buffer.from(frame.audio, "base64");
    expect(output.length).toBe(10);
    expect(output.readInt16LE(0)).toBe(0);
    expect(output.readInt16LE(2)).toBe(667);
    expect(output.readInt16LE(4)).toBe(1333);
  });

  test("the stream's position carries across chunks", () => {
    const protocol = create("grok");
    const half = Buffer.alloc(4);
    [0, 900].forEach((value, index) => half.writeInt16LE(value, index * 2));
    const first = Buffer.from(
      (JSON.parse(protocol.audioFrame(half.toString("base64"))) as { audio: string }).audio,
      "base64",
    );
    const second = Buffer.from(
      (JSON.parse(protocol.audioFrame(half.toString("base64"))) as { audio: string }).audio,
      "base64",
    );
    // No chunk loses half a sample and no chunk restarts the 3:2 step: two samples in, then
    // two more, is five out with one still in flight, not two restarted 3:2 conversions.
    expect(first.length).toBe(4);
    expect(second.length).toBe(6);
  });

  test("it takes no picture, and the setup asks for its own transcripts", () => {
    const protocol = create("grok");
    expect(protocol.imageFrames("QUJD", "image/jpeg")).toEqual([]);
    const setup = protocol.setupFrames()[0];
    expect(setup).toContain("grok-transcribe");
    expect(setup).toContain("server_vad");
  });

  test("its events map to the call's events", () => {
    const protocol = create("grok");
    expect(protocol.decode(JSON.stringify({ type: "session.updated", session: {} }))).toEqual([
      { type: "ready" },
    ]);
    expect(
      protocol.decode(JSON.stringify({ type: "response.audio_transcript.delta", delta: "hi" })),
    ).toEqual([{ type: "bot_transcript", text: "hi" }]);
    expect(protocol.decode(JSON.stringify({ type: "response.done" }))).toEqual([
      { type: "turn_complete" },
    ]);
    expect(
      protocol.decode(JSON.stringify({ type: "error", error: { message: "no quota" } })),
    ).toEqual([{ type: "error", message: "no quota" }]);
  });

  test("the socket carries the key as a bearer token", () => {
    const connection = create("grok").connect();
    expect(connection.url).toContain("api.x.ai");
    expect(connection.headers.Authorization).toBe("Bearer test-key");
  });
});
