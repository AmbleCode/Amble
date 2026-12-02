import { z } from "zod";
import {
  CloudCheckpointScopeSchema,
  CloudCheckpointSyncReceiptSchema,
} from "@getpaseo/protocol/cloud-workspace-checkpoints";
import type { CloudCheckpointHostOptions } from "./host-port.js";
import type { CheckpointBundle } from "./types.js";
import {
  CHECKPOINT_CODES,
  CHECKPOINT_LIMITS,
  CloudCheckpointError,
  assertRevision,
  fail,
  hash,
  scopeKey,
  scopeOf,
  validId,
  validateCheckpointBundle,
} from "./validation.js";

const VerifySchema = z
  .object({
    scope: CloudCheckpointScopeSchema,
    expiresAt: z.string().datetime({ offset: true }),
    allowedActions: z.array(z.enum(["verify", "put", "get"])).max(3),
    // Present only for durable automatic sync grants (cloud-control, 2026-11-07).
    automaticSync: z
      .object({
        grantId: z.string().min(1).max(160),
        renewAfter: z.string().datetime({ offset: true }),
      })
      .strict()
      .optional(),
  })
  .strict();

/** A fixed HTTPS control origin and a project-scoped token, never a cloud provider/account master key. */
export function createConfiguredCloudCheckpointBindingResolver(options: {
  endpoint: string;
  hostId: string;
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
  now?(): number;
}): CloudCheckpointHostOptions["resolveBinding"] {
  let origin: URL;
  try {
    origin = new URL(options.endpoint);
  } catch {
    fail(CHECKPOINT_CODES.INVALID);
  }
  if (
    origin.protocol !== "https:" ||
    origin.username ||
    origin.password ||
    origin.search ||
    origin.hash ||
    origin.pathname !== "/"
  )
    fail(CHECKPOINT_CODES.INVALID);
  if (!validId(options.hostId)) fail(CHECKPOINT_CODES.INVALID);
  const fetcher = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 30000;
  if (
    typeof fetcher !== "function" ||
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 100 ||
    timeoutMs > 120000
  )
    fail(CHECKPOINT_CODES.INVALID);
  const now = () => options.now?.() ?? Date.now();
  return async (input) => {
    if (!/^[A-Za-z0-9_-]{32,256}$/u.test(input.bindingToken)) fail(CHECKPOINT_CODES.DENIED);
    // Capability lives only in this binding's private transport closures. It is never logged or persisted here.
    const token = input.bindingToken;
    const proof = {
      sourceHostId: options.hostId,
      localWorkspaceId: input.localWorkspaceId,
      localProjectId: input.localProjectId,
    };
    const post = async (
      action: "verify" | "put" | "get" | "latest",
      body: unknown,
      maxBytes: number,
    ): Promise<unknown> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      timer.unref?.();
      let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
      try {
        const encoded = JSON.stringify(body);
        if (Buffer.byteLength(encoded) > CHECKPOINT_LIMITS.storedBytes)
          fail(CHECKPOINT_CODES.BLOCKED);
        const response = await fetcher(
          new URL(`/v1/cloud-checkpoint-bindings/${action}`, origin).href,
          {
            method: "POST",
            headers: {
              authorization: `Bearer ${token}`,
              "content-type": "application/json",
              accept: "application/json",
            },
            body: encoded,
            redirect: "error",
            credentials: "omit",
            cache: "no-store",
            signal: controller.signal,
          },
        );
        if (response.status === 401 || response.status === 403) fail(CHECKPOINT_CODES.DENIED);
        // CLOUD_WORKSPACE_QUOTA: grant request rate or daily new-content bytes; back off.
        if (response.status === 402) fail(CHECKPOINT_CODES.STORAGE_LIMIT);
        if (response.status === 404) fail(CHECKPOINT_CODES.INCOMPLETE);
        if (response.status === 413) fail(CHECKPOINT_CODES.BLOCKED);
        if (!response.ok || response.redirected || !response.body)
          fail(CHECKPOINT_CODES.UNAVAILABLE);
        const length = response.headers.get("content-length");
        if (length !== null && (!/^\d+$/u.test(length) || Number(length) > maxBytes))
          fail(CHECKPOINT_CODES.BLOCKED);
        reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let bytes = 0;
        while (true) {
          const next = await reader.read();
          if (next.done) break;
          bytes += next.value.byteLength;
          if (bytes > maxBytes) fail(CHECKPOINT_CODES.BLOCKED);
          chunks.push(next.value);
        }
        return JSON.parse(Buffer.concat(chunks, bytes).toString("utf8"));
      } catch (error) {
        if (error instanceof CloudCheckpointError) throw error;
        fail(CHECKPOINT_CODES.UNAVAILABLE);
      } finally {
        clearTimeout(timer);
        controller.abort(); // Also close a refused/oversized response whose body was never admitted.
        await reader?.cancel().catch(() => undefined);
      }
    };
    const inspect = async () => {
      const parsed = VerifySchema.safeParse(await post("verify", proof, 8192));
      if (
        !parsed.success ||
        parsed.data.scope.cloudComputerId !== input.cloudComputerId ||
        Date.parse(parsed.data.expiresAt) <= now() ||
        !parsed.data.allowedActions.includes("verify")
      )
        fail(CHECKPOINT_CODES.DENIED);
      return parsed.data;
    };
    const admission = await inspect();
    const scope = scopeOf(admission.scope);
    const checkScope = (candidate: typeof scope) => {
      if (scopeKey(candidate) !== scopeKey(scope)) fail(CHECKPOINT_CODES.DENIED);
    };
    return {
      bindingId: `binding-${hash(token).slice(0, 48)}`,
      hostId: options.hostId,
      localWorkspaceId: input.localWorkspaceId,
      localProjectId: input.localProjectId,
      expiresAt: admission.expiresAt,
      scope,
      ...(admission.automaticSync
        ? {
            automaticSync: {
              grantId: admission.automaticSync.grantId,
              renewAfter: admission.automaticSync.renewAfter,
              // Released only to the host's private grant store when the owner consents.
              credential: () => ({
                token,
                grantId: admission.automaticSync!.grantId,
                expiresAt: admission.expiresAt,
                renewAfter: admission.automaticSync!.renewAfter,
              }),
            },
          }
        : {}),
      async authorize(operation) {
        try {
          const current = await inspect();
          checkScope(current.scope);
          const action = checkpointTransferAction(operation);
          return (
            current.expiresAt === admission.expiresAt && current.allowedActions.includes(action)
          );
        } catch {
          return false;
        }
      },
      transport: {
        async latest(candidateScope) {
          checkScope(candidateScope);
          if (!admission.allowedActions.includes("get")) fail(CHECKPOINT_CODES.DENIED);
          const receipt = CloudCheckpointSyncReceiptSchema.nullable().safeParse(
            await post("latest", {}, 1024),
          );
          if (!receipt.success) fail(CHECKPOINT_CODES.TAMPERED);
          return receipt.data;
        },
        async put(candidateScope, candidateBundle) {
          checkScope(candidateScope);
          const bundle = validateCheckpointBundle(candidateBundle);
          checkScope(bundle.manifest.scope);
          if (!admission.allowedActions.includes("put")) fail(CHECKPOINT_CODES.DENIED);
          const receipt = CloudCheckpointSyncReceiptSchema.safeParse(
            await post("put", bundle, 1024),
          );
          if (!receipt.success || receipt.data.revision !== bundle.revision)
            fail(CHECKPOINT_CODES.INCOMPLETE);
          return { revision: receipt.data.revision };
        },
        async get(candidateScope, revision) {
          checkScope(candidateScope);
          assertRevision(revision);
          if (!admission.allowedActions.includes("get")) fail(CHECKPOINT_CODES.DENIED);
          const bundle = validateCheckpointBundle(
            (await post(
              "get",
              { scope, revision },
              CHECKPOINT_LIMITS.storedBytes,
            )) as CheckpointBundle,
          );
          checkScope(bundle.manifest.scope);
          if (bundle.revision !== revision) fail(CHECKPOINT_CODES.TAMPERED);
          return bundle;
        },
      },
    };
  };
}

function checkpointTransferAction(operation: string): "put" | "get" | "verify" {
  if (operation === "upload") return "put";
  if (operation === "download") return "get";
  return "verify";
}
