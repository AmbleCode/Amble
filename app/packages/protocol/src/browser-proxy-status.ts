/**
 * What the desktop shell and the app renderer say to each other about a host's browser proxy.
 * Both sides take their types from here so neither can change the shape on its own.
 */
import { z } from "zod";
import type { HostTransportSpec } from "./host-target.js";

export const BrowserProxyStatusSnapshotSchema = z.object({
  serverId: z.string(),
  /** Profile slug -> partition, for every profile session bound and verified on this host. */
  profilePartitions: z.record(z.string(), z.string()),
  status: z.enum(["idle", "connecting", "ready", "reconnecting", "error"]),
  error: z.string().nullable(),
  socksPort: z.number().nullable(),
});

export type BrowserProxyStatusSnapshot = z.infer<typeof BrowserProxyStatusSnapshotSchema>;
export type BrowserProxyStatus = BrowserProxyStatusSnapshot["status"];

export interface BrowserProxyEnsureInput {
  serverId: string;
  target: HostTransportSpec;
  /** The browser profile whose session to bind to the host proxy. Defaults to `default`. */
  profileSlug?: string;
  forceReconnect?: boolean;
}
