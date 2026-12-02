import { z } from "zod";

const Sender = z.strictObject({
  serverId: z.string().min(1).max(200),
  daemonPublicKeyB64: z.string().min(1).max(200).optional(),
});
export const PairingRefreshInput = z.strictObject({ blockedSenders: z.array(Sender).max(256) });
export function parsePairingRefreshInput(input: unknown) {
  const result = PairingRefreshInput.safeParse(input ?? { blockedSenders: [] });
  if (!result.success) throw new Error("PREVIEW_ACCESS_DENIED");
  return result.data;
}
export function blockedPreviewSender(
  senders: z.infer<typeof Sender>[],
  offer: z.infer<typeof Sender>,
) {
  return senders.some((sender) =>
    sender.daemonPublicKeyB64 && offer.daemonPublicKeyB64
      ? sender.daemonPublicKeyB64 === offer.daemonPublicKeyB64
      : sender.serverId === offer.serverId,
  );
}
