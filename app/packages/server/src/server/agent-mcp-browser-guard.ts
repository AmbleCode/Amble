import type { RequestHandler } from "express";

/** Agent MCP is a native control endpoint, never a browser API. */
export const requireNativeAgentMcpRequest: RequestHandler = (req, res, next) => {
  if (req.headers.origin !== undefined || req.headers["sec-fetch-site"] !== undefined) {
    res.status(403).json({
      error: "Browser requests cannot use the agent control endpoint.",
      code: "OWNER_ADMISSION_DENIED",
    });
    return;
  }
  next();
};
