import http from "node:http";
import path from "node:path";
import { readLocalCredentialForTarget } from "@getpaseo/server/daemon-files";
import { desktopDaemonListen } from "@getpaseo/server/desktop-daemon-listen";

type LocalOwnerFeature =
  | "client-preview"
  | "remote-access"
  | "account-access"
  | "managed-ai"
  | "locked-host"
  | "web-access"
  | "browser-access"
  | "browser-press-guard"
  | "computer-use"
  | "public-links"
  | "manager-lifecycle"
  | "cross-host-agent";

function unavailableError(feature: LocalOwnerFeature): Error {
  return new Error(
    {
      "managed-ai": "MANAGED_AI_UNAVAILABLE",
      "account-access": "ACCOUNT_ACCESS_UNAVAILABLE",
      "client-preview": "PREVIEW_HOST_UNAVAILABLE",
      "remote-access": "PREVIEW_HOST_UNAVAILABLE",
      "locked-host": "PREVIEW_HOST_UNAVAILABLE",
      "web-access": "PREVIEW_HOST_UNAVAILABLE",
      "browser-access": "PREVIEW_HOST_UNAVAILABLE",
      "browser-press-guard": "PREVIEW_HOST_UNAVAILABLE",
      "computer-use": "PREVIEW_HOST_UNAVAILABLE",
      "public-links": "PUBLIC_LINK_UNAVAILABLE",
      "cross-host-agent": "CROSS_HOST_BRIDGE_UNAVAILABLE",
      "manager-lifecycle": "MANAGER_UNAVAILABLE",
    }[feature],
  );
}

function isWebAccessRefusal(body: string): boolean {
  try {
    return JSON.parse(body)?.code === "WEB_ACCESS_UNAVAILABLE";
  } catch {
    return false;
  }
}

/** A status listen value that already addresses local IPC, or null for TCP. */
function listenToSocketPath(listen: string): string | null {
  const socketPath =
    listen.startsWith("pipe://") || listen.startsWith("unix://") ? listen.slice(7) : listen;
  if (!socketPath.startsWith("\\\\.\\pipe\\") && !socketPath.startsWith("/")) {
    return null;
  }
  return socketPath;
}

/**
 * Local IPC paths for owner pairing routes, in attempt order. The daemon
 * status listen covers pipe/socket daemons. A desktop-managed daemon with a
 * legacy loopback TCP listen additionally exposes owner routes on its
 * canonical home pipe (the daemon's secondary owner IPC listener), so Pair
 * Device keeps its pipe-gated channel without moving the primary TCP listen.
 * Unmanaged TCP daemons have no pipe: pairing stays unavailable by design,
 * since loopback TCP is reachable by untrusted web content.
 */
function ownerIpcSocketPaths(status: {
  listen: string | null;
  home: string;
  desktopManaged: boolean;
}): string[] {
  const paths: string[] = [];
  if (status.listen) {
    const fromListen = listenToSocketPath(status.listen);
    if (fromListen) {
      paths.push(fromListen);
    }
  }
  if (status.desktopManaged) {
    try {
      const homePipe = desktopDaemonListen(status.home);
      if (!paths.includes(homePipe)) {
        paths.push(homePipe);
      }
    } catch {
      // A relative home or an overlong socket path has no pipe; the caller
      // reports the host as unavailable.
    }
  }
  return paths;
}

/**
 * The daemon's owner pipe asks for the local credential. Amble's desktop pipe does not, and on a
 * host with a password an unexpected credential there counts as a failed password attempt.
 */
function isDaemonOwnerPipe(socketPath: string): boolean {
  return (
    socketPath.startsWith("\\\\.\\pipe\\paseo-owner-") ||
    /^owner-[0-9a-f]{16}\.sock$/.test(path.posix.basename(socketPath))
  );
}

function requestOverSocket(
  socketPath: string,
  feature: LocalOwnerFeature,
  route: string,
  body?: unknown,
  signal?: AbortSignal,
  credential?: string | null,
): Promise<unknown> {
  const unavailable = () => unavailableError(feature);
  return new Promise<unknown>((resolve, reject) => {
    const request = http.request(
      {
        socketPath,
        path: "/api/" + feature + route,
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          ...(credential ? { Authorization: `Bearer ${credential}` } : {}),
        },
        signal,
      },
      (response) => {
        let data = "";
        response.on("data", (chunk) => {
          data += chunk;
          if (data.length > 65536) request.destroy(new Error("PREVIEW_RESPONSE_LIMIT"));
        });
        response.on("end", () => {
          try {
            if (response.statusCode !== 200) {
              if (feature === "manager-lifecycle") {
                resolve(JSON.parse(data));
                return;
              }
              // COMPAT(accountSignOutRoute): added in v0.2.3, remove after 2027-05-30
              // once the host floor includes the explicit sign-out request.
              if (
                feature === "account-access" &&
                route === "/sign-out" &&
                response.statusCode === 404
              )
                throw new Error("ACCOUNT_ACCESS_HOST_UNSUPPORTED");
              // COMPAT(publicLinksOwnerRoute): added in v0.1.4, remove after 2027-03-25
              // once the host floor includes the owner public-link route.
              if (feature === "public-links" && response.statusCode === 404)
                throw new Error("PUBLIC_LINK_HOST_UNSUPPORTED");
              if (
                response.statusCode === 409 &&
                (feature === "remote-access" ||
                  feature === "web-access" ||
                  (feature === "client-preview" && route === "/approve")) &&
                isWebAccessRefusal(data)
              )
                throw new Error("WEB_ACCESS_UNAVAILABLE");
              throw new Error("PREVIEW_OWNER_REQUEST_DENIED");
            }
            resolve(JSON.parse(data));
          } catch (error) {
            reject(error);
          }
        });
      },
    );
    request.setTimeout(feature === "cross-host-agent" ? 65_000 : 15_000, () =>
      request.destroy(new Error("PREVIEW_CONNECTION_TIMEOUT")),
    );
    request.on("error", () => reject(unavailable()));
    request.end(body ? JSON.stringify(body) : undefined);
  });
}

export async function requestLocalOwner(
  feature: LocalOwnerFeature,
  route: string,
  body?: unknown,
  signal?: AbortSignal,
) {
  const unavailable = () => unavailableError(feature);
  if (signal?.aborted) throw unavailable();
  const { resolveDesktopDaemonStatus } = await import("./daemon-manager.js");
  const status = await resolveDesktopDaemonStatus();
  if (signal?.aborted) throw unavailable();
  if (status.status !== "running" || !status.listen)
    throw new Error("PREVIEW_LOCAL_OWNER_REQUIRED");
  return requestLocalOwnerForCapturedDaemon(feature, route, status, body, signal);
}

/** The caller captures/rechecks daemon identity; this transport never discovers a replacement. */
export async function requestLocalOwnerForCapturedDaemon(
  feature: LocalOwnerFeature,
  route: string,
  target: { home: string; listen: string | null; desktopManaged: boolean },
  body?: unknown,
  signal?: AbortSignal,
): Promise<unknown> {
  const unavailable = () => unavailableError(feature);
  if (signal?.aborted) throw unavailable();
  const socketPaths = ownerIpcSocketPaths(target);
  if (!socketPaths.length) throw new Error("PREVIEW_LOCAL_OWNER_REQUIRED");
  const transportCode = unavailable().message;
  let transportError: unknown = null;
  for (const socketPath of socketPaths) {
    try {
      const credential = isDaemonOwnerPipe(socketPath)
        ? readLocalCredentialForTarget(target.home, socketPath)
        : null;
      return await requestOverSocket(socketPath, feature, route, body, signal, credential);
    } catch (error) {
      // A daemon response (denial, malformed body) is authoritative: report
      // it instead of masking it with another path's transport failure.
      if (!(error instanceof Error) || error.message !== transportCode) {
        throw error;
      }
      transportError = error;
    }
  }
  throw transportError instanceof Error ? transportError : unavailable();
}
