import { ProviderStreamLimitError } from "../jsonl-frame-decoder.js";

// Keep pipe chunks until a complete record arrives so split UTF-8 survives and
// large histories do not require repeatedly copying a growing allocation.
export class CodexStdoutDecoder {
  private parts: Buffer[] = [];
  private length = 0;
  private closed = false;

  constructor(
    private readonly onLine: (line: string) => void,
    private readonly onError: (error: Error) => void,
    private readonly limitBytes = Number.MAX_SAFE_INTEGER,
  ) {}

  write(chunk: Buffer): void {
    if (this.closed) return;
    try {
      let start = 0;
      // Match LF, CRLF and CR without treating Unicode separators inside JSON as boundaries.
      for (let offset = 0; offset < chunk.length; offset++) {
        if (chunk[offset] !== 10 && chunk[offset] !== 13) continue;
        if (!this.consume(chunk.subarray(start, offset), true)) return;
        start = offset + 1;
      }
      this.consume(chunk.subarray(start), false);
    } catch (error) {
      this.fail(error);
    }
  }

  end(): void {
    if (this.closed) return;
    try {
      const line = this.takeLine();
      this.close();
      if (line) this.onLine(line);
    } catch (error) {
      this.fail(error);
    }
  }

  close(): void {
    this.closed = true;
    this.parts = [];
    this.length = 0;
  }

  private consume(part: Buffer, complete: boolean): boolean {
    if (this.closed) return false;
    if (part.length > this.limitBytes - this.length) {
      this.fail(new ProviderStreamLimitError(this.limitBytes));
      return false;
    }
    if (part.length) {
      this.parts.push(part);
      this.length += part.length;
    }
    if (complete) {
      const line = this.takeLine();
      if (line) this.onLine(line);
    }
    return !this.closed;
  }

  private takeLine(): string {
    if (!this.length) return "";
    const buffer = this.parts.length === 1 ? this.parts[0] : Buffer.concat(this.parts, this.length);
    this.parts = [];
    this.length = 0;
    return buffer.toString("utf8");
  }

  private fail(error: unknown): void {
    this.close();
    this.onError(error instanceof Error ? error : new Error("Codex output decoding failed"));
  }
}
