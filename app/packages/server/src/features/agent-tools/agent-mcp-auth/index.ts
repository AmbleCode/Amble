import type { NextFunction, Request, RequestHandler, Response } from "express";
import {
  extractHttpBearerToken,
  isAgentMcpRequestAuthorized,
  passwordSourceKeyForHttpRequest,
} from "../../../server/auth.js";
import { isOwnerSocket } from "../../../server/owner-ipc.js";
import { deriveAgentMcpCapability } from "../../../server/agent/runtime-mcp-config.js";
import type { HttpResourceBudget } from "../../../server/http-resource-budget.js";

export {
  createOpeningAgentDiscovery,
  openWithToolDiscovery,
  type OpenToolDiscovery,
} from "./opening-discovery.js";

export interface AgentMcpAuthDeps {
  /** Disabled endpoints answer 404 before any credential is read. */
  enabled(): boolean;
  /**
   * An endpoint that stays reachable while disabled. Upstream delivers a voice-only speak tool to
   * a running voice session on this computer even when MCP injection is off; only the loopback
   * request of an agent with active voice tools may ask for that.
   */
  reachableWhenDisabled?(req: Request): boolean;
  /** Read per request: the password can change while the host runs. */
  getPasswordHash(): string | undefined;
  verifyPassword(
    token: string,
    options?: { sourceKey?: string },
  ): Promise<{ ok: boolean; throttled: boolean }>;
  /** Daemon-run root; per-agent capabilities are derived from it. */
  capabilityRoot: string;
  agentExists(agentId: string): boolean;
  /** The agent a per-agent token was issued to. */
  resolveAgentToken?(token: string): string | null;
  isAgentActive?(agentId: string): boolean;
  budget: HttpResourceBudget;
  onError(err: unknown): void;
}

/** A caller id is an opaque, unpadded, bounded string; anything else cannot name an agent. */
export function resolveMcpCaller(raw: Request["query"][string]): string | undefined {
  return typeof raw === "string" && raw.length > 0 && raw.length <= 100 && raw.trim() === raw
    ? raw
    : undefined;
}

/**
 * Authenticates the native agent MCP endpoint before the shared JSON parser reads a body: a wrong
 * credential is 401 whatever the body is, and an unauthenticated body is never parsed. This route
 * is exempt from the daemon-password middleware, so this is its only credential check. Except
 * over the owner pipe, a caller-scoped URL accepts only a capability for that existing agent.
 */
export function createAgentMcpAuthMiddleware(deps: AgentMcpAuthDeps): RequestHandler {
  /** A per-agent token binds its caller, on every transport. */
  const authorizeByIdentity = (req: Request, res: Response): boolean | null => {
    const header = req.header("authorization");
    if (!header) return null;
    const token = extractHttpBearerToken(header);
    const boundAgentId = token ? (deps.resolveAgentToken?.(token) ?? null) : null;
    if (boundAgentId === null) return null;
    if (
      Object.hasOwn(req.query, "callerAgentId") &&
      resolveMcpCaller(req.query.callerAgentId) !== boundAgentId
    ) {
      res.status(403).json({ error: "callerAgentId does not match token" });
      return false;
    }
    if (deps.isAgentActive?.(boundAgentId) !== true) {
      res.status(401).json({ error: "Unauthorized" });
      return false;
    }
    return true;
  };

  const authorize = async (req: Request, res: Response): Promise<boolean> => {
    const identified = authorizeByIdentity(req, res);
    if (identified !== null) return identified;
    // The owner pipe with no Authorization header is the owner, whatever caller it names.
    if (!req.header("authorization") && isOwnerSocket(req.socket)) return true;
    const password = deps.getPasswordHash();
    const release = password ? deps.budget.acquireAuthentication(req, res) : () => {};
    if (!release) return false;
    let authorized: boolean;
    let throttled = false;
    try {
      authorized = await isAgentMcpRequestAuthorized({
        password,
        verifyPassword: async (token) => {
          const verification = await deps.verifyPassword(token, {
            sourceKey: passwordSourceKeyForHttpRequest(req),
          });
          throttled = verification.throttled;
          return verification;
        },
        capabilityToken: deps.capabilityRoot,
        authorizationHeader: req.header("authorization"),
        // Defined for any callerAgentId query, including a malformed or unknown ID.
        ...(Object.hasOwn(req.query, "callerAgentId")
          ? {
              scopedCapabilityToken: (() => {
                const callerId = resolveMcpCaller(req.query.callerAgentId);
                return callerId && deps.agentExists(callerId)
                  ? deriveAgentMcpCapability(deps.capabilityRoot, callerId)
                  : null;
              })(),
            }
          : {}),
      });
    } finally {
      release();
    }
    if (req.aborted || res.destroyed || res.writableEnded) return false;
    if (!authorized && throttled)
      res.status(429).json({ error: "Too many authentication attempts" });
    else if (!authorized) res.status(401).json({ error: "Unauthorized" });
    return authorized;
  };
  return (req: Request, res: Response, next: NextFunction) => {
    if (!deps.enabled() && !deps.reachableWhenDisabled?.(req)) {
      res.status(404).json({ error: "Agent MCP endpoint disabled" });
      return;
    }
    void (async () => {
      try {
        if (await authorize(req, res)) next();
      } catch (err) {
        deps.onError(err);
        if (!res.headersSent) res.status(500).json({ error: "Internal MCP server error" });
      }
    })();
  };
}
