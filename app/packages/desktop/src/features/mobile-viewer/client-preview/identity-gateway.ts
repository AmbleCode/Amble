import { PREVIEW_APP_ICON_RESPONSE_LIMIT } from "@getpaseo/protocol/preview-app-icon";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { PreviewOfferSchema } from "@getpaseo/protocol/client-preview";
import {
  IdentityChallengeRequestSchema,
  IdentityChallengeSchema,
  IdentityProofSchema,
  type IdentityChallenge,
} from "@getpaseo/protocol/client-identity";
import { identityAuthorityDigest, verifyClientIdentity } from "@getpaseo/relay/e2ee";
import { openPreviewChannel } from "./transport.js";
import { exchange } from "../../../daemon/encrypted-relay.js";
type Channel = Awaited<ReturnType<typeof openPreviewChannel>>["channel"];
interface Pending {
  origin: string;
  abort: AbortController;
  timer: ReturnType<typeof setTimeout>;
  channel?: Channel;
  challenge?: IdentityChallenge;
  consumed?: boolean;
}
/** Opaque tickets route a browser's proof; they never replace proof or sign on its behalf. */
export function createIdentityGateway(open: typeof openPreviewChannel = openPreviewChannel) {
  const pending = new Map<string, Pending>();
  let disposed = false;
  function cancel(ticket: string) {
    const value = pending.get(ticket);
    if (!value) return;
    pending.delete(ticket);
    clearTimeout(value.timer);
    value.abort.abort();
    value.channel?.close();
  }
  async function beginExchange(origin: string, raw: unknown) {
    const begin = z
      .object({
        operation: z.literal("identity-begin"),
        offer: PreviewOfferSchema,
        request: IdentityChallengeRequestSchema,
      })
      .strict()
      .parse(raw);
    if (begin.request.operation !== "preview.enroll" && begin.request.operation !== "preview.link")
      throw new Error("PAIRING_IDENTITY_DENIED");
    if (pending.size >= 8) throw new Error("PAIRING_IDENTITY_DENIED");
    const ticket = randomBytes(24).toString("hex"),
      abort = new AbortController();
    const entry: Pending = { origin, abort, timer: setTimeout(() => cancel(ticket), 5000) };
    entry.timer.unref();
    pending.set(ticket, entry);
    try {
      const { channel } = await open(begin.offer, abort.signal);
      if (!pending.has(ticket)) {
        channel.close();
        throw new Error("PAIRING_IDENTITY_DENIED");
      }
      entry.channel = channel;
      channel.closed(() => cancel(ticket));
      const challenge = IdentityChallengeSchema.parse(await exchange(channel, begin.request));
      if (
        !pending.has(ticket) ||
        challenge.host !== begin.offer.serverId ||
        challenge.publicKey !== begin.request.publicKey ||
        challenge.operation !== begin.request.operation ||
        challenge.authorityDigest !== begin.request.authorityDigest
      )
        throw new Error("PAIRING_IDENTITY_DENIED");
      entry.challenge = challenge;
      return { ticket, challenge };
    } catch {
      cancel(ticket);
      throw new Error("PAIRING_IDENTITY_DENIED");
    }
  }
  return {
    async handle(origin: string, raw: unknown) {
      const input = z
        .object({ operation: z.enum(["identity-begin", "identity-finish", "identity-cancel"]) })
        .passthrough()
        .parse(raw);
      if (disposed) throw new Error("PAIRING_IDENTITY_DENIED");
      if (input.operation === "identity-begin") return beginExchange(origin, raw);
      const ticket = z
          .string()
          .regex(/^[a-f0-9]{48}$/)
          .parse(input.ticket),
        entry = pending.get(ticket);
      if (!entry || entry.origin !== origin) throw new Error("PAIRING_IDENTITY_DENIED");
      if (input.operation === "identity-cancel") {
        cancel(ticket);
        return { cancelled: true };
      }
      if (entry.consumed) throw new Error("PAIRING_IDENTITY_DENIED");
      // Consume before parsing/proof/async forwarding; no retries with the same channel challenge.
      entry.consumed = true;
      try {
        const finish = z
          .object({
            operation: z.literal("identity-finish"),
            ticket: z.string(),
            input: z.discriminatedUnion("type", [
              z
                .object({
                  type: z.literal("lyre.preview.enroll"),
                  code: z.string().min(1).max(128),
                  identity: IdentityProofSchema,
                })
                .strict(),
              z
                .object({
                  type: z.literal("lyre.preview.link"),
                  credential: z.string().min(1).max(128),
                  identity: IdentityProofSchema,
                  includeAppIcon: z.literal(true).optional(),
                })
                .strict(),
            ]),
          })
          .strict()
          .parse(raw);
        const authority = "code" in finish.input ? finish.input.code : finish.input.credential;
        if (
          !entry.channel ||
          !entry.challenge ||
          entry.challenge.operation !==
            (finish.input.type === "lyre.preview.enroll" ? "preview.enroll" : "preview.link") ||
          entry.challenge.authorityDigest !== identityAuthorityDigest(authority) ||
          !verifyClientIdentity(entry.challenge, finish.input.identity.signature)
        )
          throw new Error("PAIRING_IDENTITY_DENIED");
        return await exchange(
          entry.channel,
          finish.input,
          "includeAppIcon" in finish.input
            ? { maxResponseChars: PREVIEW_APP_ICON_RESPONSE_LIMIT }
            : undefined,
        );
      } finally {
        cancel(ticket);
      }
    },
    close() {
      disposed = true;
      for (const ticket of pending.keys()) cancel(ticket);
    },
  };
}
