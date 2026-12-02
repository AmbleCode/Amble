import { MAX_PCM_BYTES, type Language, type ModelId } from "../shared/catalog";
import type { Action, Snapshot } from "../shared/contracts";

export interface CaptureState {
  phase: "idle" | "starting" | "recording" | "stopping" | "processing";
  bytes: number;
  text: string;
  code: string | null;
}
export interface CaptureDependencies {
  start(): Promise<void>;
  stop(): Promise<void>;
  call(action: Action): Promise<Snapshot>;
  createId(): string;
}
/** Owns only this surface's microphone attempt; transcripts never submit an agent turn. */
export class DictationSession {
  private state: CaptureState = { phase: "idle", bytes: 0, text: "", code: null };
  private listeners = new Set<() => void>();
  private chunks: string[] = [];
  private generation = 0;
  private id: string | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private disposed = false;
  private audioPending = 0;
  private selection: { model: ModelId; language: Language } | null = null;
  constructor(private deps: CaptureDependencies) {}
  activate() {
    this.disposed = false;
  }
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private update(patch: Partial<CaptureState>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }
  setText(text: string) {
    if (text.length <= 32_768) this.update({ text });
  }
  async start(model: ModelId, language: Language) {
    if (this.disposed || this.state.phase !== "idle" || this.audioPending) return;
    const generation = ++this.generation;
    this.id = this.deps.createId();
    this.chunks = [];
    this.selection = { model, language };
    this.update({ phase: "starting", bytes: 0, code: null });
    try {
      this.audioPending++;
      try {
        await this.deps.start();
      } finally {
        this.audioPending--;
      }
      if (generation !== this.generation || this.disposed) {
        await this.deps.stop();
        return;
      }
      this.update({ phase: "recording" });
      this.timer = setTimeout(() => {
        void this.finish();
      }, 30_000);
    } catch {
      if (generation === this.generation) {
        await this.cancel();
        this.update({ code: "WHISPER_MICROPHONE_DENIED" });
      }
    }
  }
  segment(pcm: string) {
    if (this.disposed || !["recording", "starting", "stopping"].includes(this.state.phase)) return;
    let padding = 0;
    if (pcm.endsWith("==")) padding = 2;
    else if (pcm.endsWith("=")) padding = 1;
    const bytes = (pcm.length / 4) * 3 - padding;
    if (
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(pcm) ||
      !bytes ||
      bytes % 2 ||
      bytes > 131_072 ||
      bytes + this.state.bytes > MAX_PCM_BYTES
    ) {
      void this.fail("WHISPER_AUDIO_LIMIT");
      return;
    }
    // Each RPC carries at most 32 KiB of base64, with boundaries divisible by 4.
    for (let offset = 0; offset < pcm.length; offset += 32_768)
      this.chunks.push(pcm.slice(offset, offset + 32_768));
    this.update({ bytes: this.state.bytes + bytes });
  }
  async finish() {
    if (this.state.phase !== "recording") return;
    clearTimeout(this.timer);
    const generation = this.generation;
    const id = this.id!;
    this.update({ phase: "stopping" });
    // Recorder fallback may emit its final segment while stop() resolves.
    try {
      this.audioPending++;
      await this.deps.stop();
    } catch {
      await this.fail("WHISPER_MICROPHONE_FAILED");
      return;
    } finally {
      this.audioPending--;
    }
    if (generation !== this.generation || this.disposed) return;
    if (!this.state.bytes) {
      await this.fail("WHISPER_AUDIO_EMPTY");
      return;
    }
    this.update({ phase: "processing" });
    try {
      await this.deps.call({ kind: "begin", operationId: id, ...this.selection! });
      for (const pcm of this.chunks) {
        if (generation !== this.generation || this.disposed) {
          await this.deps.call({ kind: "cancel", operationId: id });
          return;
        }
        await this.deps.call({ kind: "chunk", operationId: id, pcm });
      }
      this.chunks = [];
      if (generation !== this.generation || this.disposed) {
        await this.deps.call({ kind: "cancel", operationId: id });
        return;
      }
      const result = await this.deps.call({ kind: "transcribe", operationId: id });
      if (generation !== this.generation || this.disposed) return;
      const text = result.transcript
        ? [this.state.text, result.transcript].filter(Boolean).join("\n")
        : this.state.text;
      this.update({
        phase: "idle",
        ...(text.length <= 32_768 ? { text } : {}),
        code: text.length > 32_768 ? "WHISPER_TRANSCRIPT_LIMIT" : result.code,
      });
      this.id = null;
    } catch {
      if (generation === this.generation) await this.fail("WHISPER_TRANSCRIPTION_FAILED");
    }
  }
  async cancel() {
    ++this.generation;
    clearTimeout(this.timer);
    const id = this.id;
    this.id = null;
    this.chunks = [];
    this.update({ phase: "idle", bytes: 0 });
    this.audioPending++;
    try {
      await Promise.allSettled([
        this.deps.stop(),
        ...(id ? [this.deps.call({ kind: "cancel", operationId: id })] : []),
      ]);
    } finally {
      this.audioPending--;
    }
  }
  async fail(code: string) {
    await this.cancel();
    if (!this.disposed) this.update({ code });
  }
  async dispose() {
    this.disposed = true;
    await this.cancel();
  }
}
