// Web push to browsers: message encryption (RFC 8291) and server identification (VAPID, RFC 8292)
// on Node's own crypto. The browser side follows CopilotKit/OpenBot's web push (MIT).
import {
  createCipheriv,
  createECDH,
  createPrivateKey,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  sign,
  type JsonWebKey,
} from "node:crypto";
import { readFile } from "node:fs/promises";
import type { WebPushSubscription } from "@getpaseo/protocol/web-push";
import { ensurePrivateFileAsync, writePrivateFileAtomic } from "../private-files.js";

const RECORD_SIZE = 4096;
const REQUEST_TIMEOUT_MS = 10_000;
const TTL_SECONDS = 24 * 60 * 60;
const SUBJECT = "https://github.com/AmbleCode/Amble";
/** Browser push services. A subscription naming any other host is never contacted. */
const PUSH_HOSTS = [
  "fcm.googleapis.com",
  "android.googleapis.com",
  "push.services.mozilla.com",
  "push.apple.com",
  "notify.windows.com",
];

export function isPushServiceEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
    return PUSH_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
  } catch {
    return false;
  }
}

const decode = (value: string) => Buffer.from(value, "base64url");

/** The aes128gcm body of one push message (RFC 8291 section 3). */
export function encryptWebPush(
  subscription: Pick<WebPushSubscription, "p256dh" | "auth">,
  plaintext: Buffer,
  fixed?: { senderPrivateKey: Buffer; salt: Buffer },
): Buffer {
  const sender = createECDH("prime256v1");
  if (fixed) sender.setPrivateKey(fixed.senderPrivateKey);
  else sender.generateKeys();
  const senderPublic = sender.getPublicKey();
  const receiverPublic = decode(subscription.p256dh);
  const salt = fixed?.salt ?? randomBytes(16);
  const derive = (ikm: Buffer, saltValue: Buffer, info: Buffer, length: number) =>
    Buffer.from(hkdfSync("sha256", ikm, saltValue, info, length));
  const ikm = derive(
    sender.computeSecret(receiverPublic),
    decode(subscription.auth),
    Buffer.concat([Buffer.from("WebPush: info\0"), receiverPublic, senderPublic]),
    32,
  );
  const key = derive(ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
  const nonce = derive(ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12);
  const cipher = createCipheriv("aes-128-gcm", key, nonce);
  // 0x02 marks the last (only) record.
  const sealed = Buffer.concat([
    cipher.update(Buffer.concat([plaintext, Buffer.from([2])])),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(RECORD_SIZE, 16);
  header.writeUInt8(senderPublic.length, 20);
  return Buffer.concat([header, senderPublic, sealed]);
}

interface VapidKeys {
  privateKey: JsonWebKey;
  /** The uncompressed point, base64url: what a browser subscribes with. */
  publicKey: string;
}

function createKeys(): VapidKeys {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = privateKey.export({ format: "jwk" });
  const point = Buffer.concat([Buffer.from([4]), decode(jwk.x!), decode(jwk.y!)]);
  return { privateKey: jwk, publicKey: point.toString("base64url") };
}

async function loadKeys(filePath: string): Promise<VapidKeys> {
  const saved = await readFile(filePath, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (saved !== null) {
    await ensurePrivateFileAsync(filePath);
    const keys = JSON.parse(saved) as Partial<VapidKeys>;
    if (keys.privateKey && typeof keys.publicKey === "string") return keys as VapidKeys;
  }
  const keys = createKeys();
  await writePrivateFileAtomic(filePath, `${JSON.stringify(keys)}\n`);
  return keys;
}

export function vapidAuthorization(keys: VapidKeys, endpoint: string, nowMs: number): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode({ typ: "JWT", alg: "ES256" })}.${encode({
    aud: new URL(endpoint).origin,
    exp: Math.floor(nowMs / 1000) + 12 * 60 * 60,
    sub: SUBJECT,
  })}`;
  const signature = sign("sha256", Buffer.from(unsigned), {
    key: createPrivateKey({ key: keys.privateKey, format: "jwk" }),
    dsaEncoding: "ieee-p1363",
  }).toString("base64url");
  return `vapid t=${unsigned}.${signature}, k=${keys.publicKey}`;
}

export type WebPushResult = "delivered" | "gone" | "failed" | "uncertain";

export interface WebPushSender {
  /** Undefined until the key file has been read, or when it cannot be. */
  publicKey(): string | undefined;
  ready(): Promise<void>;
  send(subscription: WebPushSubscription, payload: string): Promise<WebPushResult>;
}

export function createWebPushSender(options: {
  filePath: string;
  sendRequest?: typeof fetch;
  now?: () => number;
}): WebPushSender {
  let publicKey: string | undefined;
  const keys = loadKeys(options.filePath).then((loaded) => {
    publicKey = loaded.publicKey;
    return loaded;
  });
  const ready = keys.then(
    () => undefined,
    () => undefined,
  );
  return {
    publicKey: () => publicKey,
    ready: () => ready,
    async send(subscription, payload) {
      if (!isPushServiceEndpoint(subscription.endpoint)) return "gone";
      let body: Buffer;
      let signingKeys: VapidKeys;
      try {
        signingKeys = await keys;
      } catch {
        return "failed";
      }
      try {
        body = encryptWebPush(subscription, Buffer.from(payload));
      } catch {
        return "gone";
      }
      const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
      try {
        const response = await (options.sendRequest ?? fetch)(subscription.endpoint, {
          method: "POST",
          headers: {
            Authorization: vapidAuthorization(
              signingKeys,
              subscription.endpoint,
              (options.now ?? Date.now)(),
            ),
            "Content-Encoding": "aes128gcm",
            "Content-Type": "application/octet-stream",
            TTL: String(TTL_SECONDS),
            Urgency: "high",
          },
          body: new Uint8Array(body),
          redirect: "error",
          signal: timeout,
        });
        await response.body?.cancel();
        if (response.ok) return "delivered";
        return response.status === 404 || response.status === 410 ? "gone" : "failed";
      } catch {
        return timeout.aborted ? "uncertain" : "failed";
      }
    },
  };
}
