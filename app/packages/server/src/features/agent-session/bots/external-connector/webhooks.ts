// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Callback validation, DNS-pinned public HTTPS delivery and Standard Webhooks
// signing adapt uezo/dots-bridge webhooks.py (Copyright (c) 2026 uezo, MIT).
// Full notice: legal/licenses/dots-bridge-MIT.txt.
import { lookup } from "node:dns/promises";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { Webhook } from "standardwebhooks";
import { isHttpsUrl } from "./contracts.js";

export const MAX_WEBHOOK_BODY_BYTES = 256 * 1024;
export const MAX_WEBHOOK_RESPONSE_BYTES = 16 * 1024;
export const WEBHOOK_TIMEOUT_MS = 10_000;

export interface ExternalWebhookRequest {
  url: string;
  body: Buffer;
  headers: Record<string, string>;
  timeoutMs?: number;
}

export interface ExternalWebhookResponse {
  status: number;
  body: Buffer;
  headers: Record<string, string>;
}

export type ExternalWebhookPost = (
  request: ExternalWebhookRequest,
) => Promise<ExternalWebhookResponse>;

/** Public HTTPS callback URL: HTTPS on the default port, no credentials or fragment. */
export function validateCallbackUrl(value: unknown): URL {
  if (typeof value !== "string" || !value || value.length > 2048)
    throw new Error("Callback must be an HTTPS URL.");
  if (/[\s\\\u0000-\u001f]/u.test(value) || value.includes("#"))
    throw new Error("Callback must be an HTTPS URL.");
  if (!isHttpsUrl(value, { allowPath: true })) throw new Error("Callback must be HTTPS.");
  const parsed = new URL(value);
  if (!parsed.hostname) throw new Error("Callback must be an HTTPS URL.");
  if (parsed.port && parsed.port !== "443") throw new Error("Callback must use port 443.");
  if (/[^A-Za-z0-9.:[\]-]/u.test(parsed.hostname))
    throw new Error("Callback must have a concrete hostname.");
  const hostname = parsed.hostname.replace(/^\[|\]$/gu, "").toLowerCase();
  if (isIP(hostname) && !isPublicIpAddress(hostname))
    throw new Error("Callback must be a public address.");
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  )
    throw new Error("Callback must be a public hostname.");
  return parsed;
}

export function validateSigningSecret(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("whsec_") || value.length > 512)
    throw new Error("Invalid webhook signing secret.");
  let key: Buffer;
  try {
    key = Buffer.from(value.slice(6), "base64");
  } catch {
    throw new Error("Invalid webhook signing secret.");
  }
  if (key.length < 24 || key.length > 64) throw new Error("Invalid webhook signing secret.");
  // Re-encoding catches characters Buffer.from silently ignores.
  if (key.toString("base64").replace(/=+$/u, "") !== value.slice(6).replace(/=+$/u, ""))
    throw new Error("Invalid webhook signing secret.");
  return value;
}

export function signWebhook(
  secret: string,
  messageId: string,
  timestamp: Date,
  body: Buffer,
): Record<string, string> {
  const signature = new Webhook(secret).sign(messageId, timestamp, body);
  return {
    "content-type": "application/json",
    "webhook-id": messageId,
    "webhook-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
    "webhook-signature": signature,
  };
}

function ipv4Parts(address: string): number[] | null {
  const parts = address.split(".");
  if (parts.length !== 4) return null;
  const values = parts.map(Number);
  return values.every((value) => Number.isInteger(value) && value >= 0 && value <= 255)
    ? values
    : null;
}

/** Reject loopback, private, link-local, CGNAT, multicast and documentation ranges. */
export function isPublicIpAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    const parts = ipv4Parts(address);
    if (!parts) return false;
    const [a, b] = parts as [number, number, number, number];
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 192 && b === 0 && parts[2] === 0) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    if (a === 198 && b === 51 && parts[2] === 100) return false;
    if (a === 203 && b === 0 && parts[2] === 113) return false;
    if (a >= 224) return false;
    return true;
  }
  if (version === 6) {
    const lower = address.toLowerCase();
    if (lower === "::" || lower === "::1") return false;
    // IPv4-mapped addresses are represented as ::ffff:a.b.c.d or ::ffff:xxxx.
    const mapped = /^::ffff:(.+)$/u.exec(lower)?.[1];
    if (mapped) {
      if (isIP(mapped) === 4) return isPublicIpAddress(mapped);
      const hex = mapped.split(":");
      if (hex.length === 2) {
        const high = parseInt(hex[0]!, 16);
        const low = parseInt(hex[1]!, 16);
        if (Number.isFinite(high) && Number.isFinite(low)) {
          const v4 = [high >> 8, high & 0xff, low >> 8, low & 0xff].join(".");
          return isPublicIpAddress(v4);
        }
      }
      return false;
    }
    if (lower.startsWith("64:ff9b:")) return false;
    if (lower.startsWith("2001:db8:")) return false;
    if (lower.startsWith("2001:10:") || lower.startsWith("2001:20:")) return false;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return false;
    if (
      lower.startsWith("fe8") ||
      lower.startsWith("fe9") ||
      lower.startsWith("fea") ||
      lower.startsWith("feb")
    )
      return false;
    if (lower.startsWith("ff")) return false;
    return true;
  }
  return false;
}

/**
 * Delivers one webhook to a public HTTPS endpoint. DNS is resolved once, every
 * returned address must be public, and the connection is pinned to that
 * address while Host/SNI stay the original hostname. Redirects are never
 * followed and no proxy environment variable is used.
 */
export const postPublicWebhook: ExternalWebhookPost = async (input) => {
  const parsed = validateCallbackUrl(input.url);
  if (input.body.length > MAX_WEBHOOK_BODY_BYTES) throw new Error("Webhook body too large.");
  const hostname = parsed.hostname.replace(/^\[|\]$/gu, "");
  const addresses = await lookup(hostname, { all: true, verbatim: true });
  if (addresses.length === 0) throw new Error("Callback did not resolve.");
  for (const address of addresses) {
    if (!isPublicIpAddress(address.address)) throw new Error("Callback is not public.");
  }
  const chosen = addresses[0]!;
  const timeoutMs = Math.min(Math.max(input.timeoutMs ?? WEBHOOK_TIMEOUT_MS, 1_000), 30_000);
  return await new Promise<ExternalWebhookResponse>((resolve, reject) => {
    const request = httpsRequest(
      {
        protocol: "https:",
        hostname,
        port: 443,
        path: `${parsed.pathname}${parsed.search}`,
        method: "POST",
        servername: hostname,
        agent: false,
        headers: {
          ...input.headers,
          host: parsed.host,
          "content-length": String(input.body.length),
          "content-type": input.headers["content-type"] ?? "application/json",
        },
        lookup: (_hostname, options, callback) => {
          if (typeof options === "object" && options && "all" in options && options.all) {
            (callback as (error: Error | null, addresses: unknown) => void)(null, [
              { address: chosen.address, family: chosen.family },
            ]);
          } else {
            callback(null, chosen.address, chosen.family);
          }
        },
      },
      (response) => {
        const chunks: Buffer[] = [];
        let total = 0;
        response.on("data", (chunk: Buffer) => {
          total += chunk.length;
          if (total > MAX_WEBHOOK_RESPONSE_BYTES) {
            request.destroy(new Error("Callback response too large."));
            return;
          }
          chunks.push(chunk);
        });
        response.on("error", reject);
        response.on("end", () => {
          const headers: Record<string, string> = {};
          for (const [key, value] of Object.entries(response.headers)) {
            if (typeof value === "string") headers[key.toLowerCase()] = value;
            else if (Array.isArray(value)) headers[key.toLowerCase()] = value.join(", ");
          }
          resolve({ status: response.statusCode ?? 0, body: Buffer.concat(chunks), headers });
        });
      },
    );
    request.setTimeout(timeoutMs, () => request.destroy(new Error("Callback timed out.")));
    request.on("error", reject);
    request.end(input.body);
  });
};
