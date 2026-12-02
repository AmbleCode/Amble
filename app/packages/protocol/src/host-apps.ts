import { z } from "zod";

/**
 * Host installed-application catalog for owner-facing pickers (Settings →
 * Remote Desktop → Add streamable app).
 *
 * Additive: gate on `server_info.features.hostApps`, advertised only by hosts
 * that can enumerate their own applications. Hosts that cannot answer with
 * `supported: false` plus a reason rather than an empty list.
 *
 * `target` is a host path and `iconDataUrl` is a bounded 32x32 PNG. This is
 * deliberately separate from the stream protocol, where viewers only ever see
 * opaque source ids: the catalog is owner-level (`daemon.manage`) settings data.
 */
export const HOST_APPS_FEATURE = "hostApps" as const;

/** Per-icon bound; a 32x32 PNG is normally a few kilobytes. */
export const HOST_APP_ICON_MAX_CHARS = 24_000;
/** Total icon budget for one response, so a large catalog cannot bloat the frame. */
export const HOST_APPS_TOTAL_ICON_MAX_CHARS = 700_000;
export const HOST_APPS_MAX = 200;

export const HostAppSchema = z.object({
  /** Stable host-assigned handle; not a path. */
  id: z.string().min(1).max(200),
  name: z.string().min(1).max(200),
  /** Host path of the application executable or bundle. */
  target: z.string().min(1).max(500),
  /** `data:image/png;base64,…`; absent when the host could not extract one. */
  iconDataUrl: z.string().min(1).max(HOST_APP_ICON_MAX_CHARS).optional(),
});
export type HostApp = z.infer<typeof HostAppSchema>;

export const HostAppsListRequestSchema = z.object({
  type: z.literal("host.apps.list.request"),
  requestId: z.string().min(1).max(200),
});
export type HostAppsListRequest = z.infer<typeof HostAppsListRequestSchema>;

export const HostAppsListResponseSchema = z.object({
  type: z.literal("host.apps.list.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    /** False when this host cannot enumerate its applications. */
    supported: z.boolean(),
    /** Why enumeration is unavailable; set only when `supported` is false. */
    reason: z.string().min(1).max(300).optional(),
    apps: z.array(HostAppSchema).max(HOST_APPS_MAX),
  }),
});
export type HostAppsListResponse = z.infer<typeof HostAppsListResponseSchema>;
