import {
  createRemoteAccessTime,
  type RemoteAccessTime,
  type RemoteTimeDeployment,
  type RemoteTimeReservation,
} from "./service.js";

/** What every viewing owner (preview, app streams, whole desktop) depends on. */
export type RemoteAccessTimeMeter = Pick<RemoteAccessTime, "open" | "close">;

const UNMETERED: RemoteTimeReservation = { allowed: () => true, release: () => {} };

/**
 * Meters relayed viewing against the plan's monthly hours once the account service reports
 * a matching policy, and behaves exactly as an unmetered host until then.
 *
 * The deployment is probed once, when this is created, and never re-selected for the life of
 * the process (a host started against an unmigrated backend keeps its earlier policy until
 * its next restart). `legacy` returns an always-allowed reservation for a paid host, so existing
 * previews and streams are not interrupted by a missing or older backend (a Free host that names
 * a surface is refused instead: its allowance exists only where it is metered); `unavailable`
 * (explicit 401/403) refuses every view; `ready` reserves ten-second windows per stream.
 */
export function createDeferredRemoteAccessTime(input: {
  probe: () => Promise<RemoteTimeDeployment>;
  dependencies: ConstructorParameters<typeof RemoteAccessTime>[0];
}): RemoteAccessTimeMeter {
  let service: RemoteAccessTime | undefined;
  let closed = false;
  const ready: Promise<RemoteAccessTime | undefined> = input
    .probe()
    // A failed probe is the same as no backend: the earlier policy stays in force.
    .catch((): RemoteTimeDeployment => "legacy")
    .then((deployment) => {
      service = createRemoteAccessTime(deployment, input.dependencies);
      if (closed) service?.close();
      return service;
    });
  return {
    async open(signal, expired, viewing, surface) {
      const meter = await ready;
      if (!meter) {
        // A host without a paid plan names its surface. It is allowed only because the account
        // service meters it, so an unmigrated or unreachable backend refuses it, never waves it
        // through. Paid hosts keep the earlier policy.
        if (surface) throw new Error("PREVIEW_PAID_REQUIRED");
        return UNMETERED;
      }
      return meter.open(signal, expired, viewing, surface);
    },
    close() {
      closed = true;
      service?.close();
    },
  };
}
