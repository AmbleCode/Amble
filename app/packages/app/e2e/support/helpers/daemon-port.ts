// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  ownerRequest,
  readOwnerEndpointFromHome,
} from "../../../../server/src/server/test-utils/owner-request";
import { escapeRegex } from "./regex";

/**
 * Resolves the isolated E2E daemon's port, which Playwright's globalSetup
 * publishes into the environment before any spec runs. Helpers and specs that
 * build daemon WebSocket URLs, route patterns, or host endpoints share this
 * accessor instead of re-reading the env var.
 *
 * The port guard is a hard guardrail: 6777 is Amble's default daemon (6767 is
 * upstream's), which manages real agents. The e2e port is never legitimately
 * either, so refusing them here keeps every test off the developer daemon.
 */
export function getE2EDaemonPort(): string {
  const port = process.env.E2E_DAEMON_PORT;
  if (!port) {
    throw new Error("E2E_DAEMON_PORT is not set (expected from the Playwright worker fixture).");
  }
  if (port === "6767" || port === "6777") {
    throw new Error("E2E_DAEMON_PORT must not point at a developer daemon (6767 or 6777).");
  }
  return port;
}

export function getE2EMcpRequestInit(): RequestInit {
  const ambleHome = process.env.E2E_AMBLE_HOME;
  if (!ambleHome) {
    throw new Error("E2E_AMBLE_HOME is not set (expected from the Playwright worker fixture).");
  }
  const endpoint = readOwnerEndpointFromHome(ambleHome);
  if (!endpoint) {
    throw new Error(
      `E2E daemon in ${ambleHome} has not published an ownerEndpoint in its pid file.`,
    );
  }
  return ownerRequest(endpoint);
}

/**
 * Playwright `routeWebSocket` matcher for a WebSocket on `port`. Matches the
 * `:<port>` segment at a word boundary, so it catches the URL regardless of
 * host or path. Use this when intercepting connections to an arbitrary port
 * (e.g. blocking an unreachable test host); for the E2E daemon itself, prefer
 * `daemonWsRoutePattern()`.
 */
export function wsRoutePatternForPort(port: string): RegExp {
  return new RegExp(`:${escapeRegex(port)}\\b`);
}

/** `routeWebSocket` matcher for the isolated E2E daemon's WebSocket. */
export function daemonWsRoutePattern(): RegExp {
  return wsRoutePatternForPort(getE2EDaemonPort());
}
