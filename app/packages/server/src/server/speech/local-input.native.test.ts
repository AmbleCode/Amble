import { expect, test } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pino from "pino";
import { createLocalVoiceInput } from "./local-input.js";
import {
  LocalSpeechWorkerClient,
  WorkerBackedSpeechToTextProvider,
} from "./providers/local/worker-client.js";
import { Pcm16MonoResampler } from "../agent/pcm16-resampler.js";
import { parsePcm16MonoWav, wordSimilarity } from "../test-utils/dictation-e2e.js";
import {
  createVoiceInputRuntime,
  createManagedVoiceRuntime,
} from "../../features/voice/managed-voice/index.js";
import { OpenAISTT } from "./providers/openai/stt.js";

// Opt-in local native acceptance. Never downloads models or uses a cloud provider/key.
test.skipIf(!process.env.LYRE_LOCAL_VOICE_TEST_MODELS)(
  "existing local worker transcribes through the normal PCM adapter and debits the guest ledger",
  async () => {
    const logger = pino({ level: "silent" });
    const client = new LocalSpeechWorkerClient({
      logger,
      config: {
        modelsDir: process.env.LYRE_LOCAL_VOICE_TEST_MODELS!,
        voiceSttModel: "parakeet-tdt-0.6b-v2-int8",
        dictationSttModel: "parakeet-tdt-0.6b-v2-int8",
        voiceTtsModel: "kokoro-en-v0_19",
      },
    });
    const home = mkdtempSync(join(tmpdir(), "amble-guest-native-"));
    const provider = new WorkerBackedSpeechToTextProvider(client, "dictationStt");
    const voice = createVoiceInputRuntime({
      home,
      local: createLocalVoiceInput(() => provider, logger),
      managed: createManagedVoiceRuntime({ service: null }),
    });
    const session = new OpenAISTT(
      {
        apiKey: "unused",
        managed: {
          maximumAudioMs: () => Math.min(voice.status().usage?.remainingMs ?? 0, 120_000),
          transcribe: voice.transcribe,
        },
      },
      logger,
    ).createSession({ logger });
    try {
      const fixture = new URL(
        "../../../../app/e2e/support/fixtures/recording.wav",
        import.meta.url,
      );
      const baseline = readFileSync(new URL("recording.baseline.txt", fixture), "utf8");
      const { pcm16, sampleRate } = parsePcm16MonoWav(readFileSync(fixture));
      const pcm = new Pcm16MonoResampler({
        inputRate: sampleRate,
        outputRate: 24_000,
      }).processChunk(pcm16);
      const transcript = new Promise<string>((resolve, reject) => {
        session.on("transcript", (event) => {
          if (event.isFinal) resolve(event.transcript);
        });
        session.on("error", reject);
      });
      await session.connect();
      session.appendPcm16(pcm);
      session.commit();
      const text = await transcript;
      expect(text.trim().length).toBeGreaterThan(0);
      expect(wordSimilarity(baseline, text)).toBeGreaterThan(0.6);
      expect(voice.status().usage?.tier).toBe("guest");
      expect(voice.status().usage?.remainingMs).toBe(Math.floor(300_000 - pcm.length / 48));
    } finally {
      session.close();
      voice.close();
      client.shutdown();
      rmSync(home, { recursive: true, force: true });
    }
  },
  50_000,
);
