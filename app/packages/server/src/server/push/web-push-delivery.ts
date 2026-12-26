import { parseWebPushToken } from "@getpaseo/protocol/web-push";
import type { PushDeliverySummary, PushPayload } from "./push-service.js";
import type { WebPushSender } from "./web-push.js";

/** Push services take about 4 KB; a long body is cut rather than dropped. */
const BODY_MAX = 600;
const MESSAGE_MAX = 3000;

function message(payload: PushPayload): string {
  const short = { title: payload.title.slice(0, 120), body: payload.body.slice(0, BODY_MAX) };
  const full = JSON.stringify({ ...short, data: payload.data });
  return Buffer.byteLength(full) <= MESSAGE_MAX ? full : JSON.stringify(short);
}

/** Sends one notification to each browser still allowed to get it. */
export async function sendWebPushes(input: {
  tokens: readonly string[];
  payload: PushPayload;
  sender: WebPushSender | undefined;
  getEligibleTokens(): ReadonlySet<string>;
  revoke(token: string): () => void;
}): Promise<PushDeliverySummary> {
  const summary: PushDeliverySummary = { delivered: 0, muted: 0, failed: 0, uncertain: 0 };
  if (input.tokens.length === 0) return summary;
  const eligible = input.getEligibleTokens();
  const text = message(input.payload);
  await Promise.all(
    input.tokens.map(async (token) => {
      if (!eligible.has(token)) {
        summary.muted += 1;
        summary.reason ??= "device_preferences";
        return;
      }
      const revoke = input.revoke(token);
      const subscription = parseWebPushToken(token);
      const result =
        subscription && input.sender ? await input.sender.send(subscription, text) : "failed";
      if (result === "delivered") summary.delivered += 1;
      else if (result === "uncertain") summary.uncertain += 1;
      else {
        summary.failed += 1;
        summary.reason ??= result === "gone" ? "subscription_gone" : "web_push_failed";
        if (result === "gone") revoke();
      }
    }),
  );
  return summary;
}
