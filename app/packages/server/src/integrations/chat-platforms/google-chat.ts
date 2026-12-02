import {
  createPrivateKey,
  createPublicKey,
  createSign,
  verify,
  type JsonWebKey,
} from "node:crypto";
import type { ChatKind } from "../../features/chat-agents/channel-agent/index.js";
import { readPlatformText } from "./body.js";
import {
  PlatformFailure,
  checkAccess,
  createLifecycle,
  defuseMentions,
  record,
  requestJson,
  splitPlain,
  text,
  type ExtraPlatformFactory,
} from "./extra-common.js";

const ISSUER = "chat@system.gserviceaccount.com";
const JWKS_URL = `https://www.googleapis.com/service_accounts/v1/jwk/${ISSUER}`;
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/chat.bot";
function indexKeys(value: unknown): Map<string, JsonWebKey> {
  const byKid = new Map<string, JsonWebKey>();
  for (const entry of Array.isArray(value) ? value.slice(0, 20) : []) {
    const jwk = record(entry);
    if (typeof jwk.kid === "string" && jwk.kty === "RSA") byKid.set(jwk.kid, jwk as JsonWebKey);
  }
  return byKid;
}
const b64url = (value: Buffer | string) => Buffer.from(value).toString("base64url");

function googleChatKind(space: Record<string, unknown>): ChatKind {
  if (space.type === "DM" || space.spaceType === "DIRECT_MESSAGE") return "dm";
  if (space.type === "ROOM" || space.spaceType === "SPACE" || space.spaceType === "GROUP_CHAT")
    return "group";
  return "unknown";
}

/**
 * Google Chat app over its HTTPS endpoint (classic Chat app event format).
 * The Google-signed bearer token is verified (signature, issuer, audience,
 * expiry) BEFORE the body is parsed; sender and space are checked before text is
 * read. Replies use the Chat REST API with the service account (RS256 JWT grant).
 */
export const createGoogleChatTransport: ExtraPlatformFactory = (options, deps) => {
  const config = options.connection;
  const rawCredentials = config.credentials;
  if (rawCredentials.platform !== "google-chat") throw new Error("CHANNEL_PLATFORM_UNSUPPORTED");
  const credentials: Extract<typeof rawCredentials, { platform: "google-chat" }> = rawCredentials;
  const fetchImpl = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;
  const life = createLifecycle(options);
  const signal = life.signal;
  let keys: { at: number; byKid: Map<string, JsonWebKey> } | undefined;
  let access: { token: string; expires: number } | undefined;
  let started = false;

  async function signingKey(kid: string): Promise<JsonWebKey | undefined> {
    if (!keys || !keys.byKid.has(kid) || now() - keys.at > 3_600_000) {
      // Refetch at most once a minute so unknown kids cannot drive requests.
      if (!keys || now() - keys.at > 60_000) {
        const document = await requestJson(
          fetchImpl,
          JWKS_URL,
          { method: "GET" },
          signal,
          "CHANNEL_GOOGLE_CHAT_KEYS_UNAVAILABLE",
        );
        keys = { at: now(), byKid: indexKeys(document.keys) };
      }
    }
    return keys?.byKid.get(kid);
  }

  async function verifyBearer(header: string | null): Promise<boolean> {
    const match = /^Bearer ([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/u.exec(
      header ?? "",
    );
    if (!match || (header?.length ?? 0) > 4096) return false;
    try {
      const head = record(JSON.parse(Buffer.from(match[1]!, "base64url").toString("utf8")));
      const claims = record(JSON.parse(Buffer.from(match[2]!, "base64url").toString("utf8")));
      if (head.alg !== "RS256" || typeof head.kid !== "string") return false;
      const jwk = await signingKey(head.kid);
      if (!jwk) return false;
      const valid = verify(
        "RSA-SHA256",
        Buffer.from(`${match[1]}.${match[2]}`),
        createPublicKey({ key: jwk, format: "jwk" }),
        Buffer.from(match[3]!, "base64url"),
      );
      const seconds = Math.floor(now() / 1000);
      return (
        valid &&
        claims.iss === ISSUER &&
        claims.aud === credentials.projectNumber &&
        typeof claims.exp === "number" &&
        claims.exp > seconds - 60 &&
        (typeof claims.iat !== "number" || claims.iat < seconds + 300)
      );
    } catch {
      return false;
    }
  }

  async function accessToken(): Promise<string> {
    if (access && access.expires - 60_000 > now()) return access.token;
    // The lifetime counts from the request: a computer that slept while it was in flight must
    // not restart it on waking.
    const requestedAt = now();
    const issued = Math.floor(requestedAt / 1000);
    const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claim = b64url(
      JSON.stringify({
        iss: credentials.serviceAccountEmail,
        scope: SCOPE,
        aud: TOKEN_URL,
        iat: issued,
        exp: issued + 3000,
      }),
    );
    const signer = createSign("RSA-SHA256");
    signer.update(`${head}.${claim}`);
    const assertion = `${head}.${claim}.${signer.sign(createPrivateKey(credentials.privateKey)).toString("base64url")}`;
    const result = await requestJson(
      fetchImpl,
      TOKEN_URL,
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
          assertion,
        }).toString(),
      },
      signal,
      "CHANNEL_GOOGLE_CHAT_AUTH_FAILED",
    );
    const token = text(result.access_token, 4096);
    if (!token) throw new PlatformFailure("CHANNEL_GOOGLE_CHAT_AUTH_FAILED");
    const expires =
      requestedAt + (typeof result.expires_in === "number" ? result.expires_in * 1000 : 600_000);
    if (expires <= now()) throw new PlatformFailure("CHANNEL_GOOGLE_CHAT_AUTH_FAILED");
    access = { token, expires };
    return token;
  }

  const ack = () =>
    new Response("{}", { status: 200, headers: { "content-type": "application/json" } });

  return {
    status: life.status,
    async notify(target, message, notifySignal) {
      const thread =
        target.threadId && !target.threadId.startsWith("google-chat:")
          ? target.threadId
          : undefined;
      for (const part of splitPlain(
        defuseMentions(message).replaceAll("<users/", "<\u200busers/"),
      )) {
        if (life.closed || notifySignal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
        await requestJson(
          fetchImpl,
          `https://chat.googleapis.com/v1/${target.channelId}/messages?messageReplyOption=REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD`,
          {
            method: "POST",
            headers: {
              authorization: `Bearer ${await accessToken()}`,
              "content-type": "application/json",
            },
            body: JSON.stringify({ text: part, ...(thread ? { thread: { name: thread } } : {}) }),
          },
          AbortSignal.any([signal, notifySignal]),
          "CHANNEL_GOOGLE_CHAT_REPLY_FAILED",
        );
      }
    },
    async start() {
      if (started || life.closed) return;
      started = true;
      // Validate the key locally; it never leaves memory or appears in a code.
      try {
        createPrivateKey(credentials.privateKey);
      } catch {
        life.setState("failed", "CHANNEL_GOOGLE_CHAT_KEY_INVALID");
        return;
      }
      if (
        !config.publicWebhookUrl ||
        new URL(config.publicWebhookUrl).pathname !== `/api/channel-agent/${config.connectionId}`
      ) {
        life.setState("setup_required", "CHANNEL_GOOGLE_CHAT_CALLBACK_REQUIRED");
        return;
      }
      life.setState("setup_required", "CHANNEL_GOOGLE_CHAT_AWAITING_CALLBACK");
    },
    async stop() {
      await life.close();
    },
    async handleWebhook(request) {
      if (life.closed || !started) return new Response(null, { status: 404 });
      if (request.method !== "POST") return new Response(null, { status: 405 });
      try {
        const callbackSignal = AbortSignal.any([signal, request.signal]);
        // Authenticate Google BEFORE reading or parsing the body.
        if (!(await verifyBearer(request.headers.get("authorization"))))
          return new Response(null, { status: 401 });
        const raw = await readPlatformText(new Response(request.body), callbackSignal);
        const event = record(JSON.parse(raw));
        const message = record(event.message);
        const sender = record(message.sender);
        const space = record(message.space);
        // Sender and space are authorised before the message text is read.
        if (event.type !== "MESSAGE" || sender.type !== "HUMAN") return ack();
        const chatKind = googleChatKind(space);
        const verdict = checkAccess(config, sender.name, space.name, chatKind);
        if (verdict === "pair") {
          const target = space.name as string;
          life.pair({ userId: sender.name as string, channelId: target }, async (reply) =>
            requestJson(
              fetchImpl,
              `https://chat.googleapis.com/v1/${target}/messages`,
              {
                method: "POST",
                headers: {
                  authorization: `Bearer ${await accessToken()}`,
                  "content-type": "application/json",
                },
                body: JSON.stringify({ text: reply }),
              },
              signal,
              "CHANNEL_GOOGLE_CHAT_REPLY_FAILED",
            ),
          );
          return ack();
        }
        if (verdict !== "admit") {
          life.ignored({ userId: sender.name, channelId: space.name }, chatKind);
          return ack();
        }
        const spaceName = space.name as string;
        const messageName = text(message.name, 256);
        const body = text(message.argumentText, 40_000) ?? text(message.text, 40_000);
        const thread = text(record(message.thread).name, 256);
        const created = Date.parse(String(message.createTime));
        if (!messageName || !body?.trim() || !Number.isFinite(created)) return ack();
        life.setState("online");
        life.deliver({
          message: {
            eventId: messageName,
            platform: "google-chat",
            workspaceId: credentials.projectNumber,
            channelId: spaceName,
            threadId: thread ?? `google-chat:${spaceName}`,
            userId: sender.name as string,
            text: body.trim(),
            occurredAt: new Date(created).toISOString(),
            chatKind,
          },
          reply: async (reply, replySignal) => {
            const safe = defuseMentions(reply).replaceAll("<users/", "<​users/");
            for (const part of splitPlain(safe)) {
              if (life.closed || replySignal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
              const token = await accessToken();
              await requestJson(
                fetchImpl,
                `https://chat.googleapis.com/v1/${spaceName}/messages?messageReplyOption=REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD`,
                {
                  method: "POST",
                  headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
                  body: JSON.stringify({
                    text: part,
                    ...(thread ? { thread: { name: thread } } : {}),
                  }),
                },
                AbortSignal.any([signal, replySignal]),
                "CHANNEL_GOOGLE_CHAT_REPLY_FAILED",
              );
            }
          },
        });
        return ack();
      } catch {
        return new Response(null, { status: 400 });
      }
    },
  };
};
