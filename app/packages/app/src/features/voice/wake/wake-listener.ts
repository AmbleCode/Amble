// Modified by Amble Contributors. See app/MODIFICATIONS.md.
//
// The listener holds the microphone only while armed and hands the first match to its caller,
// then lets go (the reference's one-wake-per-arm behaviour, adapted from the MIT-licensed
// project recorded in legal/third-party-notices.txt).
import {
  compileWakePhrases,
  matchWakePhrase,
  type CompiledWakePhrase,
  type WakePhraseBinding,
} from "./wake-phrases.js";

/** One stream of transcripts on the host's speech-to-text, fed the microphone's chunks. */
export interface WakeTranscriptSession {
  push(base64Pcm16: string): void;
  close(): void;
}

export interface WakeMicrophone {
  start(onChunk: (base64Pcm16: string) => void): Promise<void>;
  stop(): Promise<void>;
}

export interface WakeListenerDeps {
  microphone: WakeMicrophone;
  openTranscript(onText: (text: string) => void): WakeTranscriptSession;
  /** A phrase matched: the caller starts a call and then leaves the listener disarmed. */
  onWake(binding: CompiledWakePhrase): void;
  onError?(error: unknown): void;
}

/**
 * Holds the microphone only while it is armed, watches the running transcript for a bound
 * phrase, and hands the first match to its caller. A match disarms it: a call owns the
 * microphone until it ends, and the caller arms again afterwards.
 */
export class WakeListener {
  private armed = false;
  private fired = false;
  private bindings: readonly WakePhraseBinding[] = [];
  private transcript: WakeTranscriptSession | null = null;
  private generation = 0;
  private heard = "";

  constructor(private readonly deps: WakeListenerDeps) {}

  get isListening(): boolean {
    return this.armed;
  }

  /** The running transcript, for the settings row that shows it was heard. */
  get lastHeard(): string {
    return this.heard;
  }

  async arm(bindings: readonly WakePhraseBinding[]): Promise<void> {
    this.bindings = compileWakePhrases(bindings);
    if (this.bindings.length === 0 || this.armed) return;
    const generation = this.generation + 1;
    this.generation = generation;
    this.fired = false;
    this.heard = "";
    this.transcript = this.deps.openTranscript((text) => this.hear(text, generation));
    try {
      await this.deps.microphone.start((chunk) => {
        this.transcript?.push(chunk);
      });
      this.armed = true;
    } catch (error) {
      this.transcript?.close();
      this.transcript = null;
      this.deps.onError?.(error);
      throw error;
    }
  }

  async disarm(): Promise<void> {
    if (!this.armed && !this.transcript) return;
    this.generation += 1;
    this.armed = false;
    const transcript = this.transcript;
    this.transcript = null;
    transcript?.close();
    await this.deps.microphone.stop().catch((error) => this.deps.onError?.(error));
  }

  private hear(text: string, generation: number): void {
    if (generation !== this.generation || !this.armed || this.fired) return;
    this.heard = text.slice(-200);
    const binding = matchWakePhrase(text, this.bindings);
    if (!binding) return;
    this.fired = true;
    // Stop before the callback so a call never starts while this listener still records.
    void this.disarm().catch(() => undefined);
    this.deps.onWake(binding);
  }
}
