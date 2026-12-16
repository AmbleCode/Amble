import { z } from "zod";
import { NativePreviewInputSchema } from "@getpaseo/protocol/native-preview";
import { NATIVE_PREVIEW_MAX_FRAME_BYTES } from "@getpaseo/protocol/native-preview";

const MAX_FRAME_BYTES = NATIVE_PREVIEW_MAX_FRAME_BYTES;
const MAX_STOP_REASON = 64;
const MAX_SEQUENCE = Number.MAX_SAFE_INTEGER;

export type NativeInteractionGrant = "view" | "control";
export interface NativeInteractionBinding {
  readonly projectId: string;
  readonly workspaceId: string;
  readonly targetId: string;
  readonly deviceId: string;
  readonly sessionId: string;
  readonly grantId: string;
  readonly grant: NativeInteractionGrant;
  readonly generation: number;
}
export type NativeInteractionOperation = "input" | "frame";
export interface NativeInteractionAuthorization {
  authorize(binding: NativeInteractionBinding, operation: NativeInteractionOperation): boolean;
}

export const NativeInteractionInputSchema = NativePreviewInputSchema;
export type NativeInteractionInput = z.infer<typeof NativeInteractionInputSchema>;

const InputEnvelopeSchema = z
  .object({
    sessionId: z.string().min(1).max(200),
    grantId: z.string().min(1).max(200),
    generation: z.number().int().positive().max(MAX_SEQUENCE),
    sequence: z.number().int().nonnegative().max(MAX_SEQUENCE),
    input: NativeInteractionInputSchema,
  })
  .strict();
const FrameSchema = z
  .object({
    sessionId: z.string().min(1).max(200),
    grantId: z.string().min(1).max(200),
    generation: z.number().int().positive().max(MAX_SEQUENCE),
    sequence: z.number().int().nonnegative().max(MAX_SEQUENCE),
    width: z.number().int().min(1).max(7680),
    height: z.number().int().min(1).max(4320),
    codec: z.enum(["png", "h264", "hevc", "vp8", "vp9", "av1"]),
    bytes: z.union([z.instanceof(Uint8Array), z.instanceof(ArrayBuffer)]),
  })
  .strict();
export type NativeInteractionFrame = z.infer<typeof FrameSchema>;

export class NativeInteractionDenied extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "NativeInteractionDenied";
  }
}
/** The device would not take this input. Nothing was sent and the session stays open. */
export class NativeInputRefused extends Error {
  constructor(readonly reason: "text-unsupported" | "text-too-long" | "text-no-field") {
    super(`NATIVE_INPUT_REFUSED:${reason}`);
    this.name = "NativeInputRefused";
  }
}
export interface NativeInteractionSession {
  readonly binding: NativeInteractionBinding;
  readonly signal: AbortSignal;
  readonly generation: number;
  assertAuthorized(operation: NativeInteractionOperation): void;
  sendInput(envelope: unknown): NativeInteractionInput;
  authorizeFrame(frame: unknown): NativeInteractionFrame;
  stop(reason?: string): void;
}
export interface CreateNativeInteractionSessionInput {
  projectId: string;
  workspaceId: string;
  targetId: string;
  deviceId: string;
  sessionId: string;
  grantId: string;
  grant: NativeInteractionGrant;
  leaseSignal: AbortSignal;
  authorization: NativeInteractionAuthorization;
  onStop?: (reason: string) => void;
}

function boundedId(value: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(value))
    throw new NativeInteractionDenied("NATIVE_TARGET_DENIED");
  return value;
}
function byteLength(bytes: Uint8Array | ArrayBuffer): number {
  return bytes.byteLength;
}

export function createNativeInteractionSession(
  input: CreateNativeInteractionSessionInput,
): NativeInteractionSession {
  const bindingBase = Object.freeze({
    projectId: boundedId(input.projectId),
    workspaceId: boundedId(input.workspaceId),
    targetId: boundedId(input.targetId),
    deviceId: boundedId(input.deviceId),
    sessionId: boundedId(input.sessionId),
    grantId: boundedId(input.grantId),
    grant: input.grant,
  });
  if (bindingBase.grant !== "view" && bindingBase.grant !== "control")
    throw new NativeInteractionDenied("NATIVE_GRANT_INVALID");
  const authorizeCallback = input.authorization.authorize.bind(input.authorization);
  const stopCallback = input.onStop;
  let stopped = false,
    generation = 1,
    stopCallbackCalled = false;
  let cleanupError: unknown;
  let lastInputSequence = -1,
    lastFrameSequence = -1;
  const controller = new AbortController();
  const leaseSignal = input.leaseSignal;

  function stopSession(reason = "NATIVE_SESSION_STOPPED"): void {
    if (stopCallbackCalled) {
      if (cleanupError !== undefined) throw cleanupError;
      return;
    }
    stopCallbackCalled = true;
    stopped = true;
    generation++;
    leaseSignal.removeEventListener("abort", onLeaseAbort);
    controller.abort(reason);
    try {
      stopCallback?.(reason.slice(0, MAX_STOP_REASON));
    } catch {
      cleanupError = new NativeInteractionDenied("NATIVE_CLEANUP_FAILED");
      throw cleanupError;
    }
  }
  const onLeaseAbort = () => {
    try {
      stopSession("LEASE_REVOKED");
    } catch (error) {
      cleanupError = error;
    }
  };
  if (leaseSignal.aborted) onLeaseAbort();
  else leaseSignal.addEventListener("abort", onLeaseAbort, { once: true });

  const currentBinding = (): NativeInteractionBinding =>
    Object.freeze({ ...bindingBase, generation });
  const denyIfStopped = () => {
    if (stopped || controller.signal.aborted)
      throw new NativeInteractionDenied("NATIVE_SESSION_STOPPED");
  };
  const authorizationFailure = (operation: NativeInteractionOperation): never => {
    stopSession("NATIVE_AUTHORIZATION_REVOKED");
    throw new NativeInteractionDenied(
      operation === "input" ? "NATIVE_INPUT_DENIED" : "NATIVE_AUTHORIZATION_DENIED",
    );
  };
  const authorize = (operation: NativeInteractionOperation): void => {
    denyIfStopped();
    const binding = currentBinding();
    if (operation === "input" && bindingBase.grant !== "control") authorizationFailure("input");
    let allowed = false;
    try {
      allowed = authorizeCallback(binding, operation);
    } catch {
      authorizationFailure(operation);
    }
    if (stopped || controller.signal.aborted)
      throw new NativeInteractionDenied("NATIVE_SESSION_STOPPED");
    if (!allowed) authorizationFailure(operation);
  };
  const assertEnvelopeBinding = (
    sessionId: string,
    grantId: string,
    envelopeGeneration: number,
  ) => {
    if (
      sessionId !== bindingBase.sessionId ||
      grantId !== bindingBase.grantId ||
      envelopeGeneration !== generation
    )
      throw new NativeInteractionDenied("NATIVE_SESSION_STALE");
  };

  return {
    get binding() {
      return currentBinding();
    },
    get signal() {
      return controller.signal;
    },
    get generation() {
      return generation;
    },
    assertAuthorized(operation) {
      authorize(operation);
    },
    sendInput(raw) {
      authorize("input");
      const parsed = InputEnvelopeSchema.safeParse(raw);
      if (!parsed.success) throw new NativeInteractionDenied("NATIVE_INPUT_INVALID");
      assertEnvelopeBinding(parsed.data.sessionId, parsed.data.grantId, parsed.data.generation);
      if (parsed.data.sequence <= lastInputSequence)
        throw new NativeInteractionDenied("NATIVE_INPUT_REPLAY");
      lastInputSequence = parsed.data.sequence;
      return parsed.data.input;
    },
    authorizeFrame(raw) {
      authorize("frame");
      const parsed = FrameSchema.safeParse(raw);
      if (!parsed.success) throw new NativeInteractionDenied("NATIVE_FRAME_INVALID");
      assertEnvelopeBinding(parsed.data.sessionId, parsed.data.grantId, parsed.data.generation);
      if (byteLength(parsed.data.bytes) > MAX_FRAME_BYTES)
        throw new NativeInteractionDenied("NATIVE_FRAME_TOO_LARGE");
      if (parsed.data.sequence <= lastFrameSequence)
        throw new NativeInteractionDenied("NATIVE_FRAME_REPLAY");
      lastFrameSequence = parsed.data.sequence;
      return parsed.data;
    },
    stop: stopSession,
  };
}
