// Still pictures of pet Bots for the watch: the sheet's first frame, small enough for one message.
// The still-picture method is the one adapted from Hermes Conduit for notification avatars
// (MIT, Copyright (c) 2026 kaishi00); see features/navigation/notification-avatars.

/** The longer side tried first, then the smaller one for a picture that is still too large. */
export const WATCH_PICTURE_SIZES = [120, 96] as const;
/** A picture is one reply, which has to stay under the message limit. */
export const WATCH_PICTURE_MAX_BYTES = 32 * 1024;
const RETRY_AFTER_MS = 60_000;

export interface WatchPetArt {
  /** Where the sheet can be read from. */
  uri: string;
  /** Who drew it, for a catalog pet. */
  credit?: string;
}

export interface WatchPicturePorts {
  now(): number;
  /** The sheet a saved pet choice names, or null when no reachable computer or catalog has it. */
  art(choice: string): Promise<WatchPetArt | null>;
  /** The sheet's first frame as a base64 PNG, at most `pixels` on its longer side. */
  render(uri: string, pixels: number): Promise<string | null>;
  /** The SHA-256 of the decoded bytes, in hex. */
  sha256(base64: string): Promise<string>;
  /** A picture became ready, so the list can be sent again. */
  ready(): void;
}

export interface WatchPetPicture {
  rev: string;
  credit?: string;
}

const decodedBytes = (base64: string) =>
  Math.floor((base64.length * 3) / 4) - (base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0);

export function createWatchPictures(ports: WatchPicturePorts) {
  const known = new Map<string, WatchPetPicture & { data: string }>();
  const pending = new Set<string>();
  const failed = new Map<string, number>();

  async function make(choice: string): Promise<boolean> {
    const art = await ports.art(choice);
    if (!art) return false;
    for (const pixels of WATCH_PICTURE_SIZES) {
      const data = await ports.render(art.uri, pixels);
      if (!data) return false;
      if (decodedBytes(data) > WATCH_PICTURE_MAX_BYTES) continue;
      const rev = (await ports.sha256(data)).slice(0, 16).toLowerCase();
      known.set(choice, { rev, data, ...(art.credit ? { credit: art.credit } : {}) });
      return true;
    }
    return false;
  }

  async function prepare(choice: string) {
    const made = await make(choice).catch(() => false);
    pending.delete(choice);
    if (!made) return void failed.set(choice, ports.now());
    failed.delete(choice);
    ports.ready();
  }

  return {
    /** The picture for a choice if it is ready. Otherwise starts making it and returns null. */
    look(choice: string): WatchPetPicture | null {
      const ready = known.get(choice);
      if (ready) {
        return { rev: ready.rev, ...(ready.credit ? { credit: ready.credit } : {}) };
      }
      const failedAt = failed.get(choice);
      if (
        pending.has(choice) ||
        (failedAt !== undefined && ports.now() - failedAt < RETRY_AFTER_MS)
      )
        return null;
      pending.add(choice);
      void prepare(choice);
      return null;
    },
    data(rev: string): string | null {
      for (const picture of known.values()) if (picture.rev === rev) return picture.data;
      return null;
    },
    /** Lets a sheet that could not be read be tried again at once. */
    retry() {
      failed.clear();
    },
    /** Forgets pictures whose sheet may have changed. */
    forget(prefix: string) {
      for (const choice of known.keys()) if (choice.startsWith(prefix)) known.delete(choice);
      for (const choice of failed.keys()) if (choice.startsWith(prefix)) failed.delete(choice);
    },
  };
}
