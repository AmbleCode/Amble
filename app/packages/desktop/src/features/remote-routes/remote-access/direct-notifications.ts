import { app, dialog } from "electron";
import { z } from "zod";
import { OwnerLanInvitationSchema } from "@getpaseo/protocol/owner-lan";
import { requestLocalOwner } from "../../../daemon/local-owner-http.js";

const responseSchema = z
  .object({
    requests: z
      .array(
        z
          .object({
            id: z.string().uuid(),
            expiresAt: z.number().finite(),
          })
          .strict(),
      )
      .max(3),
  })
  .strict();
let stopCurrent: (() => void) | undefined;

// Each poll resolves daemon status before dialing the owner pipe. That status is
// memoized while the daemon lock is unchanged, so a poll costs a lock read
// rather than a spawned CLI status process, but a poll still holds a loopback
// connection while it runs. The previous 2.5s cadence kept a connection and a
// `daemon.get_status` request in flight essentially forever. Poll on a
// notice-friendly interval instead, and back off further while no host answers.
// A pairing code stays valid for five minutes, so seconds of detection latency
// are not user-visible.
const POLL_INTERVAL_MS = 10_000;
const POLL_INTERVAL_UNREACHABLE_MS = 30_000;

/** Codes are read only over local IPC and never sent to a renderer or remote device. */
export function startDirectPairingNotifications() {
  if (stopCurrent) return stopCurrent;
  let stopped = false;
  let busy = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const poll = async (): Promise<boolean> => {
    if (stopped || busy) return false;
    busy = true;
    try {
      const { requests } = responseSchema.parse(
        await requestLocalOwner("remote-access", "/direct-notices", {}),
      );
      for (const request of requests) {
        if (stopped || request.expiresAt <= Date.now()) continue;
        // A notice creates no invitation. Issue exactly one code through trusted IPC.
        const invitation = OwnerLanInvitationSchema.parse(
          await requestLocalOwner("remote-access", "/nearby-code", {}),
        );
        if (stopped) return true;
        // A native dialog also works in Windows development, where OS toasts are unavailable.
        await dialog.showMessageBox({
          type: "info",
          title: "Amble — nearby device pairing",
          message: `Pairing code: ${invitation.code}`,
          detail:
            "A device on your local network wants to connect. Enter this code on that device to give it full host access. Only share it if you started this request. The code expires in five minutes.",
          buttons: ["Dismiss"],
          noLink: true,
        });
      }
      return true;
    } catch {
      /* Host startup, shutdown and older hosts are retried without logging secrets. */
      return false;
    } finally {
      busy = false;
    }
  };
  const schedule = (delayMs: number): void => {
    if (stopped) return;
    timer = setTimeout(() => {
      void poll().then((reachable) =>
        schedule(reachable ? POLL_INTERVAL_MS : POLL_INTERVAL_UNREACHABLE_MS),
      );
    }, delayMs);
    timer.unref();
  };
  schedule(POLL_INTERVAL_MS);
  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (timer) clearTimeout(timer);
    app.removeListener("before-quit", stop);
    stopCurrent = undefined;
  };
  stopCurrent = stop;
  app.once("before-quit", stop);
  return stop;
}
