import { Router } from "express";
import { z } from "zod";
import { requirePreviewLocalOwner } from "../../mobile-viewer/client-preview/index.js";
import type {
  ServiceProxyRouteEntry,
  ServiceProxySubsystem,
} from "../../../server/service-proxy.js";
import { projectRegisteredServiceProxyUrls } from "../../../server/service-proxy.js";
import type { PublicLinkStore } from "./store.js";

const RequestSchema = z
  .object({
    action: z.enum(["enable", "copy", "stop"]),
    workspaceId: z.string().min(1).max(200),
    scriptName: z.string().min(1).max(200),
    expiresAt: z.number().int().positive().nullable().optional(),
  })
  .strict();

function performAction(
  input: z.infer<typeof RequestSchema>,
  route: ServiceProxyRouteEntry | undefined,
  store: PublicLinkStore,
): { status: number; body: object } {
  const { action, workspaceId, scriptName } = input;
  if (action === "stop") {
    store.revoke(workspaceId, scriptName);
    return { status: 200, body: { enabled: false } };
  }
  if (
    action === "enable" &&
    input.expiresAt !== undefined &&
    input.expiresAt !== null &&
    input.expiresAt <= Date.now()
  ) {
    return { status: 400, body: { code: "PUBLIC_LINK_EXPIRY_INVALID" } };
  }
  const routeBase = route
    ? projectRegisteredServiceProxyUrls({ route, daemonPort: null }).publicProxyUrl
    : null;
  const grant =
    action === "enable"
      ? store.enable(workspaceId, scriptName, input.expiresAt ?? null, routeBase)
      : null;
  const base = routeBase ?? store.publicUrlFor(workspaceId, scriptName);
  if (!base)
    return { status: 200, body: { enabled: true, code: "PUBLIC_LINK_SERVICE_UNAVAILABLE" } };
  const token = grant?.redemptionToken ?? store.invite(workspaceId, scriptName);
  const url = new URL(base);
  url.searchParams.set("amble_public_link", token);
  return {
    status: 200,
    body: {
      enabled: true,
      url: url.toString(),
      ...(grant ? { authorizationToken: grant.accessToken } : {}),
    },
  };
}

/**
 * A computer that cannot make public links still answers the owner's read. Without this route the
 * read is a 404, which the desktop reports as a computer too old for public links.
 */
export function createPublicLinkUnavailableRoutes(disabledReason: string | null) {
  const router = Router();
  router.use(requirePreviewLocalOwner);
  router.get("/", (_req, res) => {
    res.json({
      services: [],
      previouslyPublic: [],
      disabledReason: disabledReason ?? "public_address_not_set",
    });
  });
  return router;
}

export function createPublicLinkOwnerRoutes(store: PublicLinkStore, proxy: ServiceProxySubsystem) {
  const router = Router();
  router.use(requirePreviewLocalOwner);
  router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  const rows = () => {
    const identities = new Map<string, { workspaceId: string; scriptName: string }>();
    for (const route of proxy
      .listRoutes()
      .filter((item) => item.publicHostname && item.publicBaseUrl)) {
      identities.set(JSON.stringify([route.workspaceId, route.scriptName]), {
        workspaceId: route.workspaceId,
        scriptName: route.scriptName,
      });
    }
    for (const value of store.migrationNotice()) {
      try {
        const [workspaceId, scriptName] = JSON.parse(value) as [string, string];
        identities.set(value, { workspaceId, scriptName });
      } catch {
        /* malformed legacy notice is not exposed as a service */
      }
    }
    // A grant whose service stopped is still the owner's to list and revoke.
    for (const grant of store.grants()) {
      identities.set(JSON.stringify([grant.workspaceId, grant.scriptName]), {
        workspaceId: grant.workspaceId,
        scriptName: grant.scriptName,
      });
    }
    return [...identities.values()].map(({ workspaceId, scriptName }) => {
      const state = store.stateFor(workspaceId, scriptName);
      return { workspaceId, scriptName, enabled: state.enabled, expiresAt: state.expiresAt };
    });
  };
  router.get("/", (_req, res) => {
    const services = rows();
    const previouslyPublic = store.migrationNotice();
    // The owner panel has now been shown the one-time inventory. Stop appending to it so the
    // grant file cannot grow to its own size cap through ordinary service registrations.
    store.finishMigration();
    res.json({ services, previouslyPublic });
  });
  router.post("/", (req, res) => {
    const parsed = RequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: "PUBLIC_LINK_REQUEST_INVALID" });
      return;
    }
    const { action, workspaceId, scriptName } = parsed.data;
    const route = proxy
      .listRoutes()
      .find(
        (item) =>
          item.workspaceId === workspaceId &&
          item.scriptName === scriptName &&
          item.publicHostname &&
          item.publicBaseUrl,
      );
    const legacy = store.migrationNotice().includes(JSON.stringify([workspaceId, scriptName]));
    const knownGrant = store.hasGrant(workspaceId, scriptName);
    const storedUrl = store.publicUrlFor(workspaceId, scriptName);
    const allowedWithoutRoute =
      (legacy && action !== "copy") ||
      (knownGrant && action === "stop") ||
      (action === "copy" && storedUrl !== null);
    if (!route && !allowedWithoutRoute) {
      res.status(404).json({ code: "PUBLIC_LINK_SERVICE_UNAVAILABLE" });
      return;
    }
    try {
      const result = performAction(parsed.data, route, store);
      res.status(result.status).json(result.body);
    } catch (error) {
      res.status(503).json({
        code:
          error instanceof Error &&
          (error.message === "PUBLIC_LINK_DISABLED" ||
            error.message === "PUBLIC_LINK_HTTPS_REQUIRED")
            ? error.message
            : "PUBLIC_LINK_UNAVAILABLE",
      });
    }
  });
  return router;
}
