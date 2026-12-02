import { createSigningIdentity, identityFromSeed } from "@getpaseo/relay/e2ee";
import type { DaemonTransport } from "@getpaseo/client";
import {
  createStudioEnrollmentService,
  type EnrollmentExchange,
  type InstallationIdentity,
} from "../studio-connections/enrollment";
import type {
  SecretStoragePort,
  StudioConnectionsService,
  StudioOwnerRouterPort,
} from "../studio-connections";

const IDENTITY_KEY = "lyre.studio.installationIdentity.v1";
/** One explicit editor-install identity, kept wholly within SecretStorage. */
export function createStudioEnrollmentAdapter(deps: {
  secrets: SecretStoragePort;
  connections: StudioConnectionsService;
  router: StudioOwnerRouterPort;
  isTrusted(): boolean;
  deviceModel(): string;
}) {
  let identity: Promise<InstallationIdentity> | undefined;
  const requireTrusted = () => {
    if (!deps.isTrusted()) throw new Error("AMBLE_STUDIO_CONNECTION_UNTRUSTED");
  };
  const installationIdentity = () => {
    requireTrusted();
    if (!identity)
      identity = (async () => {
        const stored = await deps.secrets.get(IDENTITY_KEY);
        requireTrusted();
        if (stored !== undefined) {
          if (stored.length > 1024) throw new Error("PAIRING_IDENTITY_DENIED");
          let value: unknown;
          try {
            value = JSON.parse(stored);
          } catch {
            throw new Error("PAIRING_IDENTITY_DENIED");
          }
          if (!value || typeof value !== "object") throw new Error("PAIRING_IDENTITY_DENIED");
          const candidate = value as Record<string, unknown>;
          if (
            candidate.version !== 1 ||
            typeof candidate.seed !== "string" ||
            typeof candidate.publicKey !== "string" ||
            Object.keys(candidate).length !== 3
          )
            throw new Error("PAIRING_IDENTITY_DENIED");
          const result = identityFromSeed(candidate.seed);
          if (result.publicKey !== candidate.publicKey) throw new Error("PAIRING_IDENTITY_DENIED");
          return result;
        }
        const generated = createSigningIdentity();
        requireTrusted();
        await deps.secrets.store(IDENTITY_KEY, JSON.stringify({ version: 1, ...generated }));
        requireTrusted();
        return generated;
      })().catch((error) => {
        identity = undefined;
        throw error;
      });
    return identity;
  };
  return createStudioEnrollmentService({
    connections: deps.connections,
    installationIdentity,
    isTrusted: deps.isTrusted,
    deviceModel: deps.deviceModel,
    openChannel: async (offer, signal) => {
      requireTrusted();
      const transport = await deps.router.openPinnedRoute(offer, signal);
      try {
        await waitOpen(transport, signal);
        requireTrusted();
        return createEnrollmentExchange(transport, signal);
      } catch (error) {
        transport.close();
        throw error;
      }
    },
  });
}

function waitOpen(transport: DaemonTransport, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup: Array<() => void> = [];
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      for (const off of cleanup.splice(0)) off();
      if (error) {
        reject(error);
        return;
      }
      resolve();
    };
    const timer = setTimeout(() => finish(new Error("PREVIEW_CONNECTION_TIMEOUT")), 15_000);
    const cancel = () => finish(new Error("OWNER_ENROLLMENT_CANCELLED"));
    signal?.addEventListener("abort", cancel, { once: true });
    cleanup.push(() => signal?.removeEventListener("abort", cancel));
    cleanup.push(
      transport.onError(() => finish(new Error("OWNER_CONNECTION_CLOSED"))),
      transport.onClose(() => finish(new Error("OWNER_CONNECTION_CLOSED"))),
    );
    cleanup.push(transport.onOpen(() => finish()));
    if (signal?.aborted) cancel();
    if (settled) for (const off of cleanup.splice(0)) off();
  });
}

/** Fixed private owner exchange; no request operation is exposed to the webview. */
export function createEnrollmentExchange(
  transport: DaemonTransport,
  signal?: AbortSignal,
): EnrollmentExchange {
  let closed = false;
  let pending: { reject(error: Error): void; cleanup(): void } | undefined;
  const close = () => {
    if (closed) return;
    closed = true;
    const request = pending;
    pending = undefined;
    request?.cleanup();
    request?.reject(new Error("OWNER_CONNECTION_CLOSED"));
    transport.close();
    signal?.removeEventListener("abort", close);
  };
  signal?.addEventListener("abort", close, { once: true });
  if (signal?.aborted) close();
  return {
    send(data) {
      if (closed) throw new Error("OWNER_CONNECTION_CLOSED");
      transport.send(data);
    },
    request(frame, maxChars) {
      if (closed || pending) return Promise.reject(new Error("OWNER_ENROLLMENT_BUSY"));
      return new Promise((resolve, reject) => {
        const cleanup: Array<() => void> = [];
        let settled = false;
        const finish = (error: Error | null, value?: unknown) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          for (const off of cleanup.splice(0)) off();
          pending = undefined;
          if (error) {
            reject(error);
            return;
          }
          resolve(value);
        };
        const timer = setTimeout(() => {
          finish(new Error("PREVIEW_CONNECTION_TIMEOUT"));
          close();
        }, 15_000);
        pending = {
          reject,
          cleanup: () => {
            clearTimeout(timer);
            for (const off of cleanup.splice(0)) off();
            settled = true;
          },
        };
        cleanup.push(
          transport.onError(() => finish(new Error("OWNER_CONNECTION_CLOSED"))),
          transport.onClose(() => finish(new Error("OWNER_CONNECTION_CLOSED"))),
        );
        cleanup.push(
          transport.onMessage((data, binary) => {
            if (binary || typeof data !== "string" || data.length > Math.min(maxChars, 65_536)) {
              finish(new Error("OWNER_ADMISSION_DENIED"));
              close();
              return;
            }
            try {
              finish(null, JSON.parse(data));
            } catch {
              finish(new Error("OWNER_ADMISSION_DENIED"));
              close();
            }
          }),
        );
        try {
          transport.send(JSON.stringify(frame));
        } catch {
          finish(new Error("OWNER_CONNECTION_CLOSED"));
          close();
        }
      });
    },
    close,
  };
}
