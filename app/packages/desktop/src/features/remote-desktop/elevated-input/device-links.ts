import { readFile, rename, writeFile } from "node:fs/promises";
import type { Duplex } from "node:stream";
import {
  ElevatedPipeDecoder,
  encodeElevatedPipeFrame,
} from "@getpaseo/protocol/desktop-elevated-pipe";
import { connectElevatedPipe } from "./pipe-connect.js";

/**
 * Which elevated input key each paired device used, so that removing a pairing also drops
 * the service's grant. A key that could not be dropped yet is kept and retried.
 */
export interface ElevatedDeviceLinks {
  remember(deviceId: string, key: Uint8Array): Promise<void>;
  forget(deviceId: string): Promise<void>;
  /** Drops whatever is still waiting. */
  flush(): Promise<void>;
}

interface Saved {
  links: Record<string, string[]>;
  forget: string[];
}

export function createElevatedDeviceLinks(options: {
  file: string;
  connect?: () => Duplex;
  timeoutMs?: number;
}): ElevatedDeviceLinks {
  const connect = options.connect ?? (() => connectElevatedPipe());
  const timeoutMs = options.timeoutMs ?? 5000;

  const load = async (): Promise<Saved> => {
    try {
      const saved = JSON.parse(await readFile(options.file, "utf8")) as Partial<Saved>;
      return { links: saved.links ?? {}, forget: saved.forget ?? [] };
    } catch {
      return { links: {}, forget: [] };
    }
  };
  const save = async (saved: Saved) => {
    await writeFile(`${options.file}.tmp`, JSON.stringify(saved), { mode: 0o600 });
    await rename(`${options.file}.tmp`, options.file);
  };

  /** True once the service says it saved the removal. */
  const drop = async (key: string): Promise<boolean> => {
    let saved = false;
    const decoder = new ElevatedPipeDecoder();
    const socket = connect();
    const timer = setTimeout(() => socket.destroy(), timeoutMs);
    socket.on("error", () => {});
    socket.once("connect", () => {
      socket.write(encodeElevatedPipeFrame({ type: "forget", deviceKey: Buffer.from(key, "hex") }));
    });
    socket.on("data", (chunk: Buffer) => {
      try {
        saved ||= decoder.push(chunk).some((frame) => frame.type === "forget");
      } catch {
        socket.destroy();
      }
    });
    await new Promise((resolve) => socket.once("close", resolve));
    clearTimeout(timer);
    return saved;
  };

  // One change at a time: the file is read and written whole.
  let queue: Promise<unknown> = Promise.resolve();
  const serially = (task: () => Promise<void>): Promise<void> => {
    const next = queue.then(task).catch(() => {});
    queue = next;
    return next;
  };

  const flushNow = async () => {
    const saved = await load();
    if (saved.forget.length === 0) return;
    const kept: string[] = [];
    for (const key of saved.forget) if (!(await drop(key))) kept.push(key);
    await save({ ...saved, forget: kept });
  };

  return {
    remember: (deviceId, key) =>
      serially(async () => {
        const saved = await load();
        const hex = Buffer.from(key).toString("hex");
        const keys = saved.links[deviceId] ?? [];
        if (!keys.includes(hex)) {
          saved.links[deviceId] = [...keys, hex];
          await save(saved);
        }
        // A hello proves nothing, so it never cancels a removal; it is a chance to finish one.
        await flushNow();
      }),
    forget: (deviceId) =>
      serially(async () => {
        const saved = await load();
        const keys = saved.links[deviceId];
        if (keys) {
          delete saved.links[deviceId];
          saved.forget = [...new Set([...saved.forget, ...keys])];
          await save(saved);
        }
        await flushNow();
      }),
    flush: () => serially(flushNow),
  };
}
