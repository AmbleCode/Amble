import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * A small private map of "where to answer a person" kept across a restart, so a platform with no
 * stable chat address can still tell the person who asked for a restart that it is back (ADR-0240).
 * Bounded, oldest first out, written with owner-only permissions. Values are short strings the
 * transport itself learned from a message that passed access control.
 */
export interface AddressBook {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
}

const MAX_ENTRIES = 200;

async function settled(promise: Promise<unknown>): Promise<void> {
  try {
    await promise;
  } catch {
    // A failed write must not block the next one; the caller sees it through the returned promise.
  }
}

export function createAddressBook(directory: string, name: string): AddressBook {
  const file = path.join(directory, name);
  let loading: Promise<Map<string, string>> | undefined;
  let tail: Promise<unknown> = Promise.resolve();
  function load(): Promise<Map<string, string>> {
    loading ??= read();
    return loading;
  }
  async function read(): Promise<Map<string, string>> {
    try {
      const parsed: unknown = JSON.parse(await readFile(file, "utf8"));
      return new Map(
        Object.entries(parsed as Record<string, unknown>).filter(
          (entry): entry is [string, string] => typeof entry[1] === "string",
        ),
      );
    } catch {
      return new Map();
    }
  }
  return {
    async get(key) {
      return (await load()).get(key);
    },
    async set(key, value) {
      const book = await load();
      if (book.get(key) === value) return;
      // The map changes before any write, so a read right after this call sees the new value.
      book.delete(key);
      book.set(key, value);
      while (book.size > MAX_ENTRIES) book.delete(book.keys().next().value as string);
      const body = JSON.stringify(Object.fromEntries(book));
      const previous = tail;
      const run = (async () => {
        await previous;
        await mkdir(directory, { recursive: true });
        const temp = `${file}.${process.pid}.tmp`;
        await writeFile(temp, body, { mode: 0o600 });
        await rename(temp, file);
      })();
      tail = settled(run);
      return run;
    },
  };
}
