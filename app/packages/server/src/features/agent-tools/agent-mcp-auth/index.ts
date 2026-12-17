import type { NextFunction, Request, RequestHandler, Response } from "express";
import { requireNativeAgentMcpRequest } from "../../../server/agent-mcp-browser-guard.js";
import { isAgentMcpRequestAuthorized } from "../../../server/auth.js";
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
  verifyPassword(token: string): Promise<{ ok: boolean; throttled: boolean }>;
  /** Daemon-run root; per-agent capabilities are derived from it. */
  capabilityRoot: string;
  /** This computer's local credential, accepted as owner proof on an unscoped URL. */
  localCredential?(): string | null;
  agentExists(agentId: string): boolean;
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
 * is exempt from the daemon-password middleware, so this is its only credential check. A
 * caller-scoped URL accepts only the capability derived for that exact, existing agent.
 */
export function createAgentMcpAuthMiddleware(deps: AgentMcpAuthDeps): RequestHandler {
  const authorize = async (req: Request, res: Response): Promise<boolean> => {
    const password = deps.getPasswordHash();
    const release = password ? deps.budget.acquireAuthentication(req, res) : () => {};
    if (!release) return false;
    let authorized: boolean;
    try {
      authorized = await isAgentMcpRequestAuthorized({
        password,
        verifyPassword: (token) => deps.verifyPassword(token),
        capabilityToken: deps.capabilityRoot,
        localCredential: deps.localCredential?.(),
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
    if (!authorized) res.status(401).json({ error: "Unauthorized" });
    return authorized;
  };
  return (req: Request, res: Response, next: NextFunction) => {
    if (!deps.enabled() && !deps.reachableWhenDisabled?.(req)) {
      res.status(404).json({ error: "Agent MCP endpoint disabled" });
      return;
    }
    requireNativeAgentMcpRequest(req, res, () => {
      void (async () => {
        try {
          if (await authorize(req, res)) next();
        } catch (err) {
          deps.onError(err);
          if (!res.headersSent) res.status(500).json({ error: "Internal MCP server error" });
        }
      })();
    });
  };
}
