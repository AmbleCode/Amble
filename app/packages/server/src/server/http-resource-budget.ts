import type { Request, Response } from "express";

// Defensive per-host HTTP work bounds, unrelated to product client/pairing limits.
// Four bcrypt checks bound CPU work; 60 starts/10s allows short local request bursts.
// Separate pools admit 16 MCP requests and 8 file streams without either starving auth.
// Trusted IPC remains exempt. Socket addresses, never proxy headers, select loopback TCP.
export const HTTP_RESOURCE_LIMITS = Object.freeze({
  authenticationStarts: 60,
  authenticationWindowMs: 10_000,
  authenticationConcurrent: 4,
  mcpConcurrent: 16,
  downloadConcurrent: 8,
});

export interface HttpWorkReservation {
  readonly responseClosed: Promise<void>;
  readonly closed: boolean;
  /** Call only after all owned asynchronous work/resources have actually settled. */
  complete(): void;
}

function isLoopbackTcp(req: Request): boolean {
  const address = req.socket.remoteAddress;
  return address === "::1" || (address !== undefined && /^(?:127\.|::ffff:127\.)/i.test(address));
}

function unavailable(req: Request, res: Response): boolean {
  return req.aborted || res.destroyed || res.writableEnded;
}

function reject(res: Response, retrySeconds: number): null {
  res.setHeader("Retry-After", String(retrySeconds));
  res.status(429).json({ error: "Too many requests" });
  return null;
}

export class HttpResourceBudget {
  private authenticationActive = 0;
  private authenticationStarts = 0;
  private authenticationResetAt = 0;
  private readonly active = { mcp: 0, download: 0 };

  // Constant-size counters, no attacker-keyed map or background cleanup timer.
  constructor(private readonly now: () => number = () => performance.now()) {}

  acquireAuthentication(req: Request, res: Response): (() => void) | null {
    if (unavailable(req, res)) return null;
    if (!isLoopbackTcp(req)) return () => {};
    const now = this.now();
    if (now >= this.authenticationResetAt) {
      this.authenticationStarts = 0;
      this.authenticationResetAt = now + HTTP_RESOURCE_LIMITS.authenticationWindowMs;
    }
    if (this.authenticationStarts >= HTTP_RESOURCE_LIMITS.authenticationStarts)
      return reject(res, Math.max(1, Math.ceil((this.authenticationResetAt - now) / 1000)));
    if (this.authenticationActive >= HTTP_RESOURCE_LIMITS.authenticationConcurrent)
      return reject(res, 1);
    this.authenticationStarts++;
    this.authenticationActive++;
    let complete = false;
    return () => {
      if (complete) return;
      complete = true;
      this.authenticationActive--;
    };
  }

  acquire(kind: "mcp" | "download", req: Request, res: Response): HttpWorkReservation | null {
    if (unavailable(req, res)) return null;
    const limited = isLoopbackTcp(req);
    const limit = HTTP_RESOURCE_LIMITS[`${kind}Concurrent`];
    if (limited && this.active[kind] >= limit) return reject(res, 1);
    if (limited) this.active[kind]++;
    let responseDone = false;
    let workDone = false;
    let released = false;
    let resolveClosed: () => void;
    const responseClosed = new Promise<void>((resolve) => {
      resolveClosed = resolve;
    });
    const release = () => {
      if (released || !responseDone || !workDone) return;
      released = true;
      if (limited) this.active[kind]--;
    };
    const closed = () => {
      responseDone = true;
      req.off("aborted", closed);
      res.off("finish", closed);
      res.off("close", closed);
      res.off("error", closed);
      resolveClosed();
      release();
    };
    req.once("aborted", closed);
    res.once("finish", closed);
    res.once("close", closed);
    res.once("error", closed);
    return {
      responseClosed,
      get closed() {
        return responseDone;
      },
      complete() {
        workDone = true;
        release();
      },
    };
  }
}
