import { isPreviewAuthOrigin } from "@getpaseo/protocol/preview-authentication";
const ID = /^[A-Za-z0-9_-]{32,128}$/;
export function parsePreviewAuthDeviceReturn(raw: string): string | null {
  try {
    if (raw.length > 2048) return null;
    const u = new URL(raw);
    return u.protocol === "lyre:" &&
      u.hostname === "preview-auth" &&
      u.pathname === "/return" &&
      !u.username &&
      !u.password &&
      !u.port &&
      !u.hash &&
      /^\?attempt=[A-Za-z0-9_-]{32,128}$/.test(u.search)
      ? u.searchParams.get("attempt")
      : null;
  } catch {
    return null;
  }
}
interface Departure {
  key: string;
  attemptId: string;
  deadline: number;
  assertCurrent(): void;
  returned(): void;
  timer: ReturnType<typeof setTimeout>;
}
/** Explicitly registered live viewer departures. Cold returns never queue. */
export class PreviewAuthBrowserDepartures {
  private live = new Map<string, Departure>();
  constructor(
    private open: (url: string) => Promise<void>,
    private now: () => number = Date.now,
  ) {}
  async launch(input: Omit<Departure, "timer"> & { url: string }) {
    input.assertCurrent();
    if (
      !ID.test(input.attemptId) ||
      input.deadline <= this.now() ||
      input.deadline - this.now() > 180000
    )
      throw new Error("PREVIEW_AUTH_EXPIRED");
    const url = new URL(input.url);
    if (!isPreviewAuthOrigin(url.origin) || url.username || url.password || url.hash)
      throw new Error("PREVIEW_AUTH_SETUP_REQUIRED");
    if (this.live.has(input.attemptId) || this.live.size >= 128)
      throw new Error("PREVIEW_AUTH_REPLAY");
    url.searchParams.set("lyre_return", `lyre://preview-auth/return?attempt=${input.attemptId}`);
    const record: Departure = {
      ...input,
      timer: setTimeout(
        () => this.retire(input.attemptId),
        Math.max(1, input.deadline - this.now()),
      ),
    };
    this.live.set(input.attemptId, record);
    try {
      input.assertCurrent();
      await this.open(url.href);
      if (this.live.get(input.attemptId) !== record) throw new Error("PREVIEW_AUTH_CHANGED");
      input.assertCurrent();
    } catch (error) {
      this.retire(input.attemptId);
      throw error;
    }
  }
  receive(raw: string): boolean {
    const id = parsePreviewAuthDeviceReturn(raw);
    if (!id) return false;
    const record = this.live.get(id);
    this.retire(id);
    if (!record || record.deadline <= this.now()) return true;
    try {
      record.assertCurrent();
      record.returned();
    } catch {
      /* Retired viewer: discard signal. */
    }
    return true;
  }
  retire(id: string) {
    const record = this.live.get(id);
    if (record) {
      clearTimeout(record.timer);
      this.live.delete(id);
    }
  }
  close(key: string) {
    for (const record of this.live.values()) if (record.key === key) this.retire(record.attemptId);
  }
}
