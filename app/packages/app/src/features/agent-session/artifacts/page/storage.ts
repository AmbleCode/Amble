// Adapted from hermes-conduit-desktop (src/renderer/src/state/livePages.ts, PageData and
// PageStorage), Copyright (c) 2026 Eric, MIT License. Changed by Amble: it reads and writes
// Amble's artifact page data, and bounds how many calls a page can have waiting.
// See legal/licenses/hermes-conduit-desktop-cc86cae-MIT.txt.
import {
  ARTIFACT_PAGE_KEY_PATTERN,
  ARTIFACT_PAGE_VALUE_MAX_BYTES,
  type ArtifactsAction,
  type ArtifactsResult,
} from "@getpaseo/protocol/artifacts";
import { sendArtifactsAction, type ArtifactsPorts } from "../client";

/** The codes a page's promise rejects with. */
export type PageStorageRefusal =
  | "bad_request"
  | "bad_key"
  | "too_large"
  | "read_only"
  | "gone"
  | "unavailable";

export type PageStorageAnswer =
  | { ok: true; value: string | null }
  | { ok: false; error: PageStorageRefusal };

/** A page is untrusted: past this many unanswered calls, further ones are refused. */
export const PAGE_STORAGE_MAX_PENDING = 64;

class Refused extends Error {
  readonly refusal: PageStorageRefusal;
  constructor(refusal: PageStorageRefusal) {
    super(refusal);
    this.refusal = refusal;
  }
}

function refusalOf(result: ArtifactsResult | null): PageStorageRefusal {
  if (result?.kind !== "error") return "unavailable";
  if (result.code === "ARTIFACTS_NOT_FOUND") return "gone";
  if (result.code === "ARTIFACTS_LIMIT") return "too_large";
  if (result.code === "ARTIFACTS_INVALID") return "bad_request";
  return "unavailable";
}

export interface PageStorage {
  /** One call from the page: the JSON text its promise resolves with, or why it rejects. */
  answer(message: unknown): Promise<PageStorageAnswer>;
}

/**
 * One open page's data: read from the host once, changed on the host first, so what it
 * holds is what the host took. An older version or an archived page only reads.
 */
export function createPageStorage(options: {
  ports: ArtifactsPorts;
  artifactId: string;
  readOnly: boolean;
}): PageStorage {
  const { ports, artifactId, readOnly } = options;
  let data: Map<string, string> | null = null;
  let reading: Promise<Map<string, string>> | null = null;
  let changes: Promise<unknown> = Promise.resolve();
  let pending = 0;

  async function send(action: ArtifactsAction): Promise<ArtifactsResult> {
    if (!ports.supportsPageData?.()) throw new Refused("unavailable");
    const result = await sendArtifactsAction(ports, action);
    if (!result || result.kind === "error") throw new Refused(refusalOf(result));
    return result;
  }

  /** Read from the host the first time it is asked for; calls that ask together share it. */
  function loaded(): Promise<Map<string, string>> {
    if (data) return Promise.resolve(data);
    reading ??= send({ op: "data.get", artifactId })
      .then((result) => {
        if (result.kind !== "data") throw new Refused("unavailable");
        data = new Map(result.entries.map((entry) => [entry.key, entry.value]));
        return data;
      })
      .finally(() => {
        reading = null;
      });
    return reading;
  }

  /** The data, once every change asked before this has landed or failed. */
  async function read(): Promise<Map<string, string>> {
    await changes.catch(() => undefined);
    return loaded();
  }

  /** One change, after the ones before it: the host first, then the copy here. */
  function change(key: string, value: string | null): Promise<void> {
    const done = changes
      .catch(() => undefined)
      .then(async () => {
        const held = await loaded();
        if (value === null) {
          await send({ op: "data.remove", artifactId, key });
          held.delete(key);
        } else {
          await send({ op: "data.set", artifactId, key, value });
          held.set(key, value);
        }
        return undefined;
      });
    changes = done;
    return done;
  }

  function checkedKey(key: unknown): string {
    if (typeof key !== "string" || !ARTIFACT_PAGE_KEY_PATTERN.test(key))
      throw new Refused("bad_key");
    return key;
  }

  async function reply(message: unknown): Promise<string | null> {
    if (!message || typeof message !== "object") throw new Refused("bad_request");
    const { op, key, value } = message as { op?: unknown; key?: unknown; value?: unknown };
    switch (op) {
      case "keys":
        return JSON.stringify([...(await read()).keys()].sort());
      case "get": {
        const name = checkedKey(key);
        return (await read()).get(name) ?? null;
      }
      case "set": {
        const name = checkedKey(key);
        if (readOnly) throw new Refused("read_only");
        if (typeof value !== "string") throw new Refused("bad_request");
        if (new TextEncoder().encode(value).length > ARTIFACT_PAGE_VALUE_MAX_BYTES)
          throw new Refused("too_large");
        try {
          JSON.parse(value);
        } catch {
          throw new Refused("bad_request");
        }
        await change(name, value);
        return null;
      }
      case "remove": {
        const name = checkedKey(key);
        if (readOnly) throw new Refused("read_only");
        await change(name, null);
        return null;
      }
      default:
        throw new Refused("bad_request");
    }
  }

  return {
    async answer(message) {
      if (pending >= PAGE_STORAGE_MAX_PENDING) return { ok: false, error: "unavailable" };
      pending += 1;
      try {
        return { ok: true, value: await reply(message) };
      } catch (error) {
        return { ok: false, error: error instanceof Refused ? error.refusal : "unavailable" };
      } finally {
        pending -= 1;
      }
    },
  };
}
