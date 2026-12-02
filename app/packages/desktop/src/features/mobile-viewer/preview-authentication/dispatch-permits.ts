import { randomBytes } from "node:crypto";
export type PreviewAuthDispatchResult = "allowed" | "PREVIEW_AUTH_CHANGED" | "PREVIEW_AUTH_EXPIRED";
export interface PreviewAuthDispatchPort {
  issue(assertCurrent: () => void): { id: string; dispose(): void };
  close(): void;
}
/** Main-process, one-use permission to emit a fixed completion in an exact guest. */
export class PreviewAuthDispatchPermits {
  private permits = new Map<string, { guest: object; assertCurrent(): void }>();
  issue(guest: object, assertCurrent: () => void) {
    if (this.permits.size >= 128) throw new Error("PREVIEW_BUFFER_LIMIT");
    const id = randomBytes(24).toString("base64url");
    this.permits.set(id, { guest, assertCurrent });
    return {
      id,
      dispose: () => {
        this.permits.delete(id);
      },
    };
  }
  consume(guest: object, raw: unknown): PreviewAuthDispatchResult {
    if (typeof raw !== "string" || !/^[A-Za-z0-9_-]{32}$/.test(raw)) return "PREVIEW_AUTH_CHANGED";
    const permit = this.permits.get(raw);
    if (!permit || permit.guest !== guest) return "PREVIEW_AUTH_CHANGED";
    this.permits.delete(raw);
    try {
      permit.assertCurrent();
      return "allowed";
    } catch (error) {
      return error instanceof Error && error.message === "PREVIEW_AUTH_EXPIRED"
        ? error.message
        : "PREVIEW_AUTH_CHANGED";
    }
  }
  retire(guest: object) {
    for (const [id, permit] of this.permits) if (permit.guest === guest) this.permits.delete(id);
  }
}
