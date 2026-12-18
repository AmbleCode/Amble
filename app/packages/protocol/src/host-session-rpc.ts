// Host wake, lock state and local file import RPC (Amble-owned).
// messages.ts imports these and adds them to its unions.
import { z } from "zod";

// COMPAT(localFileImport): additive capability gate; retain through 2027-04-02.
export const FileImportRequestSchema = z.object({
  type: z.literal("fs.file.import.request"),
  cwd: z.string(),
  path: z.string(),
  contentBase64: z.string().max(11_184_812),
  expectedRevision: z.string().nullable(),
  requestId: z.string(),
});
export const FileImportResponseSchema = z.object({
  type: z.literal("fs.file.import.response"),
  payload: z.object({
    requestId: z.string(),
    status: z.enum(["imported", "exists", "conflict", "error"]),
    revision: z.string().nullable(),
    error: z.string().nullable(),
  }),
});

// COMPAT(hostWakeGrant): added 2026-09-19. New message pair; old clients never send
// the request, so they never receive the response. Gated on
// server_info.features.hostWakeGrant. Remove the gate after 2027-03-19.
export const HostWakeGrantRequestSchema = z.object({
  type: z.literal("host.wake.grant.request"),
  requestId: z.string(),
});

export const HostWakeGrantResponseSchema = z.object({
  type: z.literal("host.wake.grant.response"),
  payload: z.object({
    requestId: z.string(),
    ok: z.boolean(),
    code: z.string().nullable(),
    grant: z
      .object({
        allowed: z.boolean(),
        // COMPAT(hostWakeAddresses): additive optional host LAN address; old clients strip it.
        targets: z.array(
          z.object({
            mac: z.string(),
            broadcast: z.string(),
            address: z.string().optional(),
          }),
        ),
      })
      .nullable(),
  }),
});

// Sent by the desktop shell (never an agent or remote client): the host's observed
// OS lock state. The daemon accepts it only from a local-owner session.
export const HostLockStateMessageSchema = z.object({
  type: z.literal("host_lock_state"),
  locked: z.boolean(),
  // Epoch millis the host observed the transition; absent means "now".
  observedAt: z.number().int().nonnegative().optional(),
});
