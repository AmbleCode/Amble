import type { ReplySpeechPort } from "./controller";
import {
  hostReplyFailure,
  hostRequestFailure,
  replySpeechFailure,
  type ReplySpeechFailure,
} from "./failure";
import { playAudioBase64 } from "./host-audio";
import type { HostVoice } from "./host-voice";
import { splitSpeechSegments } from "./speech-segments";

/** The slice of the host client read-aloud needs. */
export interface HostSynthesizer {
  synthesizeSpeech(input: {
    text: string;
    speakerId?: number;
    speed?: number;
    engine?: string;
    voice?: string;
  }): Promise<{ audioBase64: string | null; mimeType: string | null; error: string | null }>;
}

/** Segments requested ahead of the one playing, as voice mode prefetches. */
const PREFETCH_SEGMENTS = 2;

/** The host's code for a segment with nothing its voice can say, such as an emoji on its own. */
const NOTHING_TO_SAY = "KOKORO_NO_SPEAKABLE_TEXT";

type SegmentAudio =
  | { audioBase64: string; mimeType: string | null }
  | { failure: ReplySpeechFailure };

/**
 * Speaks through the computer running Amble: the host synthesizes with its voice and this device
 * plays the audio, so a phone reads aloud without its own engine. The reply is spoken in short
 * segments, each synthesized while the one before it plays, so the first words start without
 * waiting for the whole reply. A failure stops the reply and is passed to `onDone`. A segment with
 * nothing to say is passed over; it is a failure only when no segment of the reply could be spoken.
 */
export function createHostSpeechPort(
  getClient: () => HostSynthesizer | null,
  getVoice: () => HostVoice | null,
  play: (
    base64: string,
    mimeType: string | null,
    signal: AbortSignal,
  ) => Promise<void> = playAudioBase64,
): ReplySpeechPort {
  return {
    speak(text, onDone) {
      const controller = new AbortController();
      let done = false;
      const finish = (failure?: ReplySpeechFailure) => {
        if (done) return;
        done = true;
        onDone(controller.signal.aborted ? undefined : failure);
      };
      void (async (): Promise<ReplySpeechFailure | undefined> => {
        const client = getClient();
        if (!client) return replySpeechFailure("offline");
        const voice = getVoice();
        const synthesize = async (segment: string): Promise<SegmentAudio> => {
          try {
            const reply = await client.synthesizeSpeech(
              voice?.engine === "openai"
                ? { text: segment, engine: "openai", voice: voice.voice }
                : { text: segment, speakerId: voice?.speakerId ?? 0 },
            );
            return reply.audioBase64
              ? { audioBase64: reply.audioBase64, mimeType: reply.mimeType }
              : { failure: hostReplyFailure(reply.error) };
          } catch (error) {
            return { failure: hostRequestFailure(error) };
          }
        };
        const segments = splitSpeechSegments(text);
        const pending: Promise<SegmentAudio>[] = [];
        let spoke = false;
        let silent: ReplySpeechFailure | undefined;
        for (let index = 0; index < segments.length; index++) {
          while (pending.length < Math.min(index + 1 + PREFETCH_SEGMENTS, segments.length)) {
            pending.push(synthesize(segments[pending.length]));
          }
          const audio = await pending[index];
          if (controller.signal.aborted) return undefined;
          if ("failure" in audio) {
            if (audio.failure.code !== NOTHING_TO_SAY) return audio.failure;
            silent = audio.failure;
            continue;
          }
          try {
            await play(audio.audioBase64, audio.mimeType, controller.signal);
          } catch {
            return controller.signal.aborted ? undefined : replySpeechFailure("playback");
          }
          if (controller.signal.aborted) return undefined;
          spoke = true;
        }
        return spoke ? undefined : silent;
      })().then(finish, () => finish(replySpeechFailure("host")));
      return () => {
        controller.abort();
        finish();
      };
    },
  };
}
