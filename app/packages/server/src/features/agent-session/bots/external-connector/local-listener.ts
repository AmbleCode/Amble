// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// The address a user's own tunnel or proxy forwards to. A desktop-managed host listens only on a
// pipe or Unix socket, so while the Connector is on it gets a loopback-only listener that serves
// the Connector routes and nothing else. Authentication is the routes' own.
import express from "express";
import type { Logger } from "pino";
import { isSameHostname } from "../../../../server/hostnames.js";
import {
  closeListener,
  listenOnLoopback,
  type LoopbackListenerState,
} from "../../../../server/loopback-listener.js";
import {
  createExternalConnectorRoutes,
  createExternalConnectorWellKnownRoutes,
  isPublicConnectorPath,
} from "./http.js";
import type { ExternalConnectorService } from "./service.js";

/** Fixed so a configured tunnel keeps working across restarts. */
const CONNECTOR_LOCAL_PORT = 6775;

export interface ConnectorLocalAccess {
  /** Opens or closes the listener to match whether the Connector is on. */
  reconcile(enabled: boolean): Promise<void>;
  /** Where a tunnel on this computer should forward to; null while the Connector is off. */
  url(): string | null;
  close(): Promise<void>;
}

/** An app that answers the Connector routes and nothing else, for a listener of its own. */
export function createConnectorListenerApp(service: () => ExternalConnectorService | undefined) {
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    if (!isPublicConnectorPath(req.path)) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    // A web page can point its own name at 127.0.0.1. A tunnel sends either the saved public
    // hostname or, when it rewrites Host, the local address.
    const publicHostname = service()?.publicHostname();
    const allowed = ["127.0.0.1", "localhost", ...(publicHostname ? [publicHostname] : [])];
    if (!allowed.some((hostname) => isSameHostname(req.headers.host, hostname))) {
      res.status(403).json({ error: "Invalid Host header" });
      return;
    }
    next();
  });
  app.use(createExternalConnectorWellKnownRoutes(service));
  app.use("/api/external-bots", createExternalConnectorRoutes(service));
  return app;
}

export function createConnectorLocalAccess(options: {
  service: () => ExternalConnectorService | undefined;
  /** The daemon's own TCP address, when it has one. */
  getDaemonAddress: () => { host: string; port: number } | null;
  logger: Logger;
  /** Preferred port of the local listener. */
  port?: number;
}): ConnectorLocalAccess {
  let listener: LoopbackListenerState = { kind: "stopped" };
  let enabled = false;
  let closed = false;
  let applying: Promise<void> = Promise.resolve();

  const app = createConnectorListenerApp(options.service);

  async function apply(wanted: boolean): Promise<void> {
    if (!wanted || options.getDaemonAddress()) {
      const open = listener;
      listener = { kind: "stopped" };
      await closeListener(open);
      return;
    }
    if (listener.kind === "listening") return;
    const preferred = options.port ?? CONNECTOR_LOCAL_PORT;
    try {
      listener = await listenOnLoopback(app, preferred).catch((error) => {
        options.logger.warn(
          { err: error, port: preferred },
          "Connector local port is taken; using another",
        );
        return listenOnLoopback(app, 0);
      });
    } catch (error) {
      options.logger.error({ err: error }, "Connector could not open its local listener");
    }
  }

  function queue(wanted: boolean): Promise<void> {
    applying = applying.then(() => apply(wanted));
    return applying;
  }

  return {
    reconcile(next) {
      if (closed) return applying;
      enabled = next;
      return queue(next);
    },
    url() {
      if (!enabled || closed) return null;
      const daemon = options.getDaemonAddress();
      if (daemon) {
        const host = ["0.0.0.0", "::", "[::]"].includes(daemon.host) ? "127.0.0.1" : daemon.host;
        return `http://${host.includes(":") && !host.startsWith("[") ? `[${host}]` : host}:${daemon.port}`;
      }
      return listener.kind === "listening" ? `http://127.0.0.1:${listener.port}` : null;
    },
    close() {
      closed = true;
      return queue(false);
    },
  };
}
