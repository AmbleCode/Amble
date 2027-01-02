import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import { LibraryBackupError } from "./format.js";
import type { LibraryBackupService } from "./service.js";

export interface LibraryBackupSessionOptions {
  service(): LibraryBackupService;
  /** The file holds the owner's memory and skills, so only the owner may read or restore it. */
  allowed(): boolean;
  emit(message: SessionOutboundMessage, source?: object): void;
}

const failure = (error: unknown) =>
  error instanceof LibraryBackupError ? error.message : "Backup is unavailable.";

export class LibraryBackupSession {
  /** One at a time: two restores at once could each judge the same name as free. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: LibraryBackupSessionOptions) {}

  dispatch(msg: SessionInboundMessage, source?: object): Promise<void> | undefined {
    if (
      msg.type !== "library_backup.export.request" &&
      msg.type !== "library_backup.restore.request"
    )
      return undefined;
    const run = this.queue.then(() => this.run(msg, source));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async run(
    msg: Extract<
      SessionInboundMessage,
      { type: "library_backup.export.request" | "library_backup.restore.request" }
    >,
    source?: object,
  ): Promise<void> {
    const { requestId } = msg;
    const guard = () => {
      if (!this.options.allowed())
        throw new LibraryBackupError("Only the owner can back up or restore.");
    };
    if (msg.type === "library_backup.export.request") {
      let payload;
      try {
        guard();
        const result = await this.options.service().export();
        guard();
        payload = { requestId, ...result, error: null };
      } catch (error) {
        payload = { requestId, content: null, skipped: [], error: failure(error) };
      }
      this.options.emit({ type: "library_backup.export.response", payload }, source);
      return;
    }
    let payload;
    try {
      guard();
      const items = await this.options.service().restore(msg.content, msg.apply);
      guard();
      payload = { requestId, items, error: null };
    } catch (error) {
      payload = { requestId, items: [], error: failure(error) };
    }
    this.options.emit({ type: "library_backup.restore.response", payload }, source);
  }
}
