import { ARCHIVE_LIMITS, ArchivePathRegistry, refuse, safeArchivePath } from "./archive-core";
import type { ArchiveWasmModule, LibarchiveMember } from "./libarchive-adapter";
const HEAP_LIMIT = 128 * 1024 * 1024;
const CHUNK = 64 * 1024;
type WasmCall = (...args: (number | string)[]) => number | string | null;

/** One resource owner for one decode; the worker/WebView owns its external deadline. */
export class LibarchiveSession {
  private archive = 0;
  private pointer = 0;
  private buffer = 0;
  private calls = new Map<string, WasmCall>();
  constructor(private module: ArchiveWasmModule) {}
  private invoke(name: string, result: "number" | "string", args: number[]) {
    let call = this.calls.get(name);
    if (!call) {
      call = this.module.cwrap(
        name,
        result,
        args.map(() => "number"),
      );
      this.calls.set(name, call);
    }
    return call(...args);
  }
  private number(name: string, ...args: number[]) {
    return Number(this.invoke(name, "number", args));
  }
  private text(name: string, ...args: number[]) {
    return String(this.invoke(name, "string", args) || "");
  }
  private checkHeap() {
    if (this.module.HEAPU8.byteLength > HEAP_LIMIT)
      refuse("ARCHIVE_MEMORY_LIMIT", "The archive decoder exceeded its memory preview limit.");
  }
  private failure(code: string, message: string): never {
    // C errors can include member names. Inspect encryption internally; display only fixed copy.
    if (
      this.archive &&
      /encrypt|passphrase|password/i.test(this.text("archive_error_string", this.archive))
    )
      refuse("ARCHIVE_ENCRYPTED", "Encrypted archives cannot be previewed.");
    return refuse(code, message);
  }
  open(bytes: Uint8Array) {
    this.checkHeap();
    this.pointer = this.module._malloc(bytes.length);
    if (!this.pointer)
      refuse("ARCHIVE_MEMORY_LIMIT", "The archive decoder could not allocate its input buffer.");
    this.checkHeap();
    this.module.HEAPU8.set(bytes, this.pointer);
    this.archive = this.number("archive_read_new");
    if (
      !this.archive ||
      this.number("archive_read_support_filter_all", this.archive) !== 0 ||
      this.number("archive_read_support_format_all", this.archive) !== 0 ||
      this.number("archive_read_open_memory", this.archive, this.pointer, bytes.length) !== 0
    )
      this.failure("ARCHIVE_MALFORMED", "The archive decoder could not open this archive.");
    this.buffer = this.module._malloc(CHUNK);
    if (!this.buffer)
      refuse("ARCHIVE_MEMORY_LIMIT", "The archive decoder could not allocate a read buffer.");
  }
  next() {
    const entry = this.number("archive_read_next_entry", this.archive);
    this.checkHeap();
    if (!entry && this.text("archive_error_string", this.archive))
      this.failure(
        "ARCHIVE_MALFORMED",
        "The archive is malformed or uses an unavailable compression method.",
      );
    return entry;
  }
  member(entry: number, paths: ArchivePathRegistry, total: number): LibarchiveMember {
    if (this.number("archive_entry_is_encrypted", entry))
      refuse("ARCHIVE_ENCRYPTED", "Encrypted archives cannot be previewed.");
    if (
      this.text("archive_entry_symlink_utf8", entry) ||
      this.text("archive_entry_hardlink_utf8", entry)
    )
      refuse("ARCHIVE_LINK", "Archive links cannot be previewed.");
    const type = this.number("archive_entry_filetype", entry);
    if (type !== 0o100000 && type !== 0o040000)
      refuse("ARCHIVE_LINK", "Archive special files cannot be previewed.");
    const path = safeArchivePath(this.text("archive_entry_pathname_utf8", entry));
    const size = this.number("archive_entry_size", entry);
    paths.add(path, type === 0o040000);
    if (
      !Number.isSafeInteger(size) ||
      size < 0 ||
      size > ARCHIVE_LIMITS.member ||
      total + size > ARCHIVE_LIMITS.expanded
    )
      refuse("ARCHIVE_EXPANSION_LIMIT", "The expanded archive exceeds the preview limit.");
    const seconds = this.number("archive_entry_mtime", entry);
    const modified =
      Number.isFinite(seconds) && Math.abs(seconds) <= 8640000000000
        ? new Date(seconds * 1000).toISOString()
        : undefined;
    return { path, directory: type === 0o040000, size, modified };
  }
  readMember(declared: number) {
    const chunks: Uint8Array[] = [];
    let length = 0;
    for (;;) {
      const actual = this.number("archive_read_data", this.archive, this.buffer, CHUNK);
      this.checkHeap();
      if (actual < 0 || actual > CHUNK)
        this.failure("ARCHIVE_INTEGRITY", "The selected archive member could not be decoded.");
      if (!actual) break;
      length += actual;
      if (length > declared || length > ARCHIVE_LIMITS.member)
        refuse(
          "ARCHIVE_EXPANSION_LIMIT",
          "The selected member exceeds its declared preview limit.",
        );
      chunks.push(this.module.HEAPU8.slice(this.buffer, this.buffer + actual));
    }
    if (length !== declared)
      refuse("ARCHIVE_INTEGRITY", "The selected archive member has an inconsistent size.");
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return bytes;
  }
  skip() {
    if (this.number("archive_read_data_skip", this.archive) !== 0)
      refuse("ARCHIVE_MALFORMED", "The archive member could not be skipped safely.");
  }
  dispose() {
    if (this.archive) this.number("archive_read_free", this.archive);
    if (this.buffer) this.module._free(this.buffer);
    if (this.pointer) this.module._free(this.pointer);
  }
}
