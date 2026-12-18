import { createHmac, timingSafeEqual } from "node:crypto";
import { readPlatformText } from "./body.js";
import {
  checkAccess,
  createLifecycle,
  requestJson,
  splitPlain,
  stripMarkdown,
  survivesStripMarkdown,
  text,
  type ExtraPlatformFactory,
} from "./extra-common.js";

const API = "https://api.twilio.com/2010-04-01/Accounts";
const SMS_LIMIT = 1_500;
const EMPTY_TWIML = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';

const equal = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};
const twiml = (status = 200) =>
  new Response(status === 200 ? EMPTY_TWIML : null, {
    status,
    headers: { "content-type": "application/xml" },
  });

/** The signed URL with the scheme's default port added or removed; Twilio may sign either form. */
function portVariant(url: string): string | undefined {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") return undefined;
  const authority = parsed.port === "443" ? parsed.hostname : `${parsed.hostname}:443`;
  // `URL` drops an explicit default port, so the variant is built by hand.
  return `https://${authority}${parsed.pathname}`;
}

/**
 * Twilio `X-Twilio-Signature`: base64 HMAC-SHA1, keyed by the auth token, over the public callback
 * URL followed by every POST parameter (name then value) sorted by name.
 */
export function twilioSignature(authToken: string, url: string, form: URLSearchParams): string {
  const pairs = [...form.entries()].sort(([a, av], [b, bv]) => {
    if (a !== b) return a < b ? -1 : 1;
    if (av === bv) return 0;
    return av < bv ? -1 : 1;
  });
  return createHmac("sha1", authToken)
    .update(url + pairs.map(([name, value]) => name + value).join(""))
    .digest("base64");
}

/**
 * SMS through Twilio (ADR-0211). Portions Copyright (c) 2025 Nous Research (MIT).
 * Inbound is
 * a signed webhook, outbound the Messages REST call. There is no switch that disables
 * signature checks; the callback also has to name the
 * connection's own account and number; and only listed or paired numbers reach the agent.
 */
export const createSmsTransport: ExtraPlatformFactory = (options, deps) => {
  const config = options.connection;
  const rawCredentials = config.credentials;
  if (rawCredentials.platform !== "sms") throw new Error("CHANNEL_PLATFORM_UNSUPPORTED");
  const credentials: Extract<typeof rawCredentials, { platform: "sms" }> = rawCredentials;
  const fetchImpl = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;
  const life = createLifecycle(options, { shows: survivesStripMarkdown });
  let started = false;
  const callbackUrl = () => config.publicWebhookUrl;

  const send = (to: string, body: string, replySignal: AbortSignal) =>
    requestJson(
      fetchImpl,
      `${API}/${credentials.accountSid}/Messages.json`,
      {
        method: "POST",
        headers: {
          authorization: `Basic ${Buffer.from(`${credentials.accountSid}:${credentials.authToken}`).toString("base64")}`,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ From: credentials.phoneNumber, To: to, Body: body }).toString(),
      },
      AbortSignal.any([life.signal, replySignal]),
      "CHANNEL_SMS_REPLY_FAILED",
    );
  async function sendText(to: string, value: string, replySignal: AbortSignal) {
    for (const part of splitPlain(stripMarkdown(value), SMS_LIMIT)) {
      if (life.closed || replySignal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
      await send(to, part, replySignal);
    }
  }

  function verified(form: URLSearchParams, signature: string | null): boolean {
    const url = callbackUrl();
    if (!signature || !url) return false;
    const urls = [url, portVariant(url)].filter((entry): entry is string => entry !== undefined);
    return urls.some((entry) =>
      equal(signature, twilioSignature(credentials.authToken, entry, form)),
    );
  }

  return {
    status: life.status,
    async notify(target, message, notifySignal) {
      if (!target.userId) throw new Error("CHANNEL_NOTIFY_UNSUPPORTED");
      await sendText(target.userId, message, notifySignal);
    },
    async start() {
      if (started || life.closed) return;
      started = true;
      const url = callbackUrl();
      if (!url || new URL(url).pathname !== `/api/channel-agent/${config.connectionId}`) {
        life.setState("setup_required", "CHANNEL_SMS_CALLBACK_REQUIRED");
        return;
      }
      life.setState("setup_required", "CHANNEL_SMS_AWAITING_CALLBACK");
    },
    async stop() {
      await life.close();
    },
    async handleWebhook(request) {
      if (life.closed || !started) return new Response(null, { status: 404 });
      if (request.method !== "POST") return new Response(null, { status: 405 });
      let raw: string;
      try {
        raw = await readPlatformText(
          new Response(request.body),
          AbortSignal.any([life.signal, request.signal]),
        );
      } catch {
        return twiml(400);
      }
      // Twilio signs the parameters, so they are split into pairs first; nothing is read as a
      // message until the signature over them has been checked.
      const form = new URLSearchParams(raw);
      if (!verified(form, request.headers.get("x-twilio-signature"))) {
        options.onDiagnostic?.("CHANNEL_SMS_SIGNATURE_INVALID");
        return twiml(403);
      }
      const from = form.get("From") ?? "";
      const sid = form.get("MessageSid") ?? "";
      // A signed callback for another account or number is not for this connection.
      if (
        form.get("AccountSid") !== credentials.accountSid ||
        form.get("To") !== credentials.phoneNumber ||
        !/^[+0-9]{5,20}$/u.test(from) ||
        !/^(SM|MM)[0-9a-f]{32}$/u.test(sid)
      )
        return twiml();
      if (from === credentials.phoneNumber) return twiml();
      const verdict = checkAccess(
        { ...config, allowedChannelIds: [credentials.phoneNumber] },
        from,
        credentials.phoneNumber,
        "dm",
      );
      if (verdict === "pair") {
        life.pair({ userId: from, channelId: credentials.phoneNumber }, (reply) =>
          sendText(from, reply, life.signal),
        );
        return twiml();
      }
      if (verdict !== "admit") {
        life.ignored({ userId: from, channelId: credentials.phoneNumber }, "dm");
        return twiml();
      }
      const body = text(form.get("Body")?.trim(), 4_096);
      if (!body) return twiml();
      life.setState("online");
      life.deliver({
        message: {
          eventId: sid,
          platform: "sms",
          workspaceId: credentials.phoneNumber,
          channelId: credentials.phoneNumber,
          threadId: `sms:${credentials.phoneNumber}:${from}`,
          userId: from,
          text: body,
          occurredAt: new Date(now()).toISOString(),
          chatKind: "dm",
        },
        reply: (reply, replySignal) => sendText(from, reply, replySignal),
      });
      return twiml();
    },
  };
};
