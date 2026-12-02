import type { OwnerConnectionOffer, OwnerLanOffer } from "@getpaseo/protocol/owner-lan";
import { authenticatedOwnerLanOffer } from "@getpaseo/client/internal/owner-routing";
import type { EnrollmentRecord } from "./enrollment-client";

/** Prove the learned route works before asking the daemon client to reconnect. */
export async function canUpgradeBrowserLanRoute(
  record: EnrollmentRecord,
  offer: OwnerLanOffer,
  open: (offer: OwnerConnectionOffer, signal?: AbortSignal) => Promise<{ close(): void }>,
  signal: AbortSignal,
): Promise<boolean> {
  const pinned = authenticatedOwnerLanOffer(offer, record.offer);
  if (signal.aborted) return false;
  const attempt = new AbortController();
  let cancel = () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const interrupted = new Promise<false>((resolve) => {
      cancel = () => {
        resolve(false);
        attempt.abort();
      };
      signal.addEventListener("abort", cancel, { once: true });
      // The relay remains usable while the browser presents local-network
      // permission. Match the socket's 10-second open budget here; the next
      // connection retains the existing 1.5-second LAN-first deadline.
      timer = setTimeout(cancel, 10000);
    });
    return await Promise.race([
      open(pinned, attempt.signal).then((channel) => {
        channel.close();
        return !attempt.signal.aborted && !signal.aborted;
      }),
      interrupted,
    ]);
  } catch (error) {
    if (error instanceof Error && error.message === "E2EE_UPDATE_REQUIRED") throw error;
    return false;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
    attempt.abort();
  }
}
