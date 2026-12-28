// The phones one app may notify. Kept in Amble's own folder on this computer, never in the
// project. A code comes from a public web page, so everything in it is checked and bounded.
import { createHash, randomUUID } from "node:crypto";
import { realpathSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { writePrivateFileAtomic } from "../../../server/private-files.js";
import {
  createWebPushSender,
  isPushServiceEndpoint,
  type WebPushSender,
} from "../../../server/push/web-push.js";
import { CODE_PREFIX } from "./assets.js";

export const MAX_PHONES = 10;
const MAX_CODE = 2000;

export interface Phone {
  id: string;
  label: string;
  addedAt: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export function parsePhoneCode(code: string, publicKey: string) {
  const text = code.replace(/\s+/g, "");
  const invalid = "That is not a phone code. Copy the whole code shown by the app on your phone.";
  if (text.length > MAX_CODE || !text.startsWith(CODE_PREFIX)) throw new Error(invalid);
  let value: Record<string, unknown>;
  try {
    value = JSON.parse(Buffer.from(text.slice(CODE_PREFIX.length), "base64url").toString("utf8"));
  } catch {
    throw new Error(invalid);
  }
  const { e: endpoint, p: p256dh, a: auth, k } = value ?? {};
  const decoded = (field: unknown) =>
    typeof field === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(field)
      ? Buffer.from(field, "base64url")
      : Buffer.alloc(0);
  const point = decoded(p256dh);
  if (
    typeof endpoint !== "string" ||
    endpoint.length > 1024 ||
    !isPushServiceEndpoint(endpoint) ||
    point.length !== 65 ||
    point[0] !== 4 ||
    decoded(auth).length !== 16
  )
    throw new Error(invalid);
  if (k !== publicKey.slice(0, 16))
    throw new Error(
      "That code is for a different app, or an older copy of this one. Publish again, reopen the app on your phone and turn notifications on again.",
    );
  return { endpoint, p256dh: p256dh as string, auth: auth as string };
}

/** Changes to one app's list run one at a time. */
const queues = new Map<string, Promise<unknown>>();

export function createPhoneStore(options: {
  home: string;
  cwd: string;
  sender?: WebPushSender;
}) {
  const key = createHash("sha256").update(realpathSync.native(options.cwd)).digest("hex");
  const folder = join(options.home, key.slice(0, 32));
  const file = join(folder, "phones.json");
  const sender = options.sender ?? createWebPushSender({ filePath: join(folder, "keys.json") });

  async function load(): Promise<{ address?: string; phones: Phone[] }> {
    const saved = await readFile(file, "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (saved === null) return { phones: [] };
    const value = JSON.parse(saved);
    return { address: value.address, phones: value.phones ?? [] };
  }

  async function change<T>(edit: (state: Awaited<ReturnType<typeof load>>) => T): Promise<T> {
    const run = async () => {
      const state = await load();
      const result = edit(state);
      await writePrivateFileAtomic(file, `${JSON.stringify(state)}\n`);
      return result;
    };
    const next = (queues.get(file) ?? Promise.resolve()).then(run, run);
    queues.set(file, next);
    return next;
  }

  async function publicKey(): Promise<string> {
    await sender.ready();
    const value = sender.publicKey();
    if (!value) throw new Error("Amble could not read this app's notification key.");
    return value;
  }

  return {
    load,
    publicKey,
    setAddress: (address: string) =>
      change((state) => {
        state.address = address;
      }),
    async add(code: string, label: string) {
      const subscription = parsePhoneCode(code, await publicKey());
      await change((state) => {
        state.phones = state.phones.filter((phone) => phone.endpoint !== subscription.endpoint);
        if (state.phones.length >= MAX_PHONES)
          throw new Error(`An app can notify ${MAX_PHONES} phones. Remove one first.`);
        state.phones.push({
          id: randomUUID(),
          label: label.trim().slice(0, 40) || "Phone",
          addedAt: new Date().toISOString(),
          ...subscription,
        });
      });
    },
    remove: (id: string) =>
      change((state) => {
        state.phones = state.phones.filter((phone) => phone.id !== id);
      }),
    async send(title: string, body: string) {
      const { phones } = await load();
      const payload = JSON.stringify({ title: title.slice(0, 120), body: body.slice(0, 600) });
      const results = await Promise.all(
        phones.map(async (phone) => ({ phone, result: await sender.send(phone, payload) })),
      );
      const gone = new Set(
        results.filter((item) => item.result === "gone").map((item) => item.phone.id),
      );
      if (gone.size)
        await change((state) => {
          state.phones = state.phones.filter((phone) => !gone.has(phone.id));
        });
      return {
        total: phones.length,
        delivered: results.filter((item) => item.result === "delivered").length,
        removed: gone.size,
      };
    },
  };
}
