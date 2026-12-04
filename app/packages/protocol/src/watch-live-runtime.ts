import { z } from "zod";

// COMPAT(watchLiveRuntime, ADR-0079 amendment 2026-11-26): the optional host component for
// watch live calls. A host without the feature advertises no flag and receives no request; a
// client without it never sends one. Status is readable by a computer manager; install and remove
// require computer management and an explicit owner opt-in.

const requestId = z.string();

export const WatchLiveRuntimeStatusRequestSchema = z
  .object({
    type: z.literal("speech.watch_runtime.status.request"),
    requestId,
  })
  .strict();

export const WatchLiveRuntimeInstallRequestSchema = z
  .object({
    type: z.literal("speech.watch_runtime.install.request"),
    requestId,
    // The literal true is the explicit Owner action; a default or inferred value is not consent.
    ownerOptIn: z.literal(true),
  })
  .strict();

export const WatchLiveRuntimeRemoveRequestSchema = z
  .object({
    type: z.literal("speech.watch_runtime.remove.request"),
    requestId,
  })
  .strict();

export const WatchLiveRuntimeRequestSchema = z.discriminatedUnion("type", [
  WatchLiveRuntimeStatusRequestSchema,
  WatchLiveRuntimeInstallRequestSchema,
  WatchLiveRuntimeRemoveRequestSchema,
]);

export const WatchLiveRuntimeStatusSchema = z.union([
  z.literal("ready"),
  z.literal("absent"),
]);

const responsePayload = z.object({
  requestId: z.string(),
  status: WatchLiveRuntimeStatusSchema,
  version: z.string().nullable(),
  installedAt: z.string().nullable(),
  error: z.string().nullable(),
});

export const WatchLiveRuntimeStatusResponseSchema = z
  .object({
    type: z.literal("speech.watch_runtime.status.response"),
    payload: responsePayload,
  })
  .strict();

export const WatchLiveRuntimeInstallResponseSchema = z
  .object({
    type: z.literal("speech.watch_runtime.install.response"),
    payload: responsePayload,
  })
  .strict();

export const WatchLiveRuntimeRemoveResponseSchema = z
  .object({
    type: z.literal("speech.watch_runtime.remove.response"),
    payload: responsePayload,
  })
  .strict();

export const WatchLiveRuntimeResponseSchema = z.union([
  WatchLiveRuntimeStatusResponseSchema,
  WatchLiveRuntimeInstallResponseSchema,
  WatchLiveRuntimeRemoveResponseSchema,
]);

export type WatchLiveRuntimeRequest = z.infer<typeof WatchLiveRuntimeRequestSchema>;
export type WatchLiveRuntimeResponse = z.infer<typeof WatchLiveRuntimeResponseSchema>;
export type WatchLiveRuntimeStatus = z.infer<typeof WatchLiveRuntimeStatusSchema>;
