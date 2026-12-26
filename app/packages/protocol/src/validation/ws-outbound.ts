// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { WSOutboundMessageSchema as SourceWSOutboundMessageSchema } from "../messages.js";
import { LocalPublishResponseSchema } from "../local-publish.js";
import { ViewerAppResponseSchema } from "../viewer-app.js";
import { ZodRealError } from "zod";
import type { z } from "zod";
import {
  SessionOutboundMessageValidators,
  WSOutboundEnvelope,
} from "../generated/validation/ws-outbound.aot.js";
import type { SessionOutboundMessage, WSOutboundMessage } from "../messages.js";
import { safeParseSkippingUnknownVariants, type WireReadResult } from "./unknown-variants.js";

type ValidationResult<T> = { success: true; data: T } | { success: false; error: z.ZodError };

interface GeneratedValidator<T> {
  safeParse(input: unknown): ValidationResult<T>;
}

// The generated metadata wraps each schema as `{ schema }`, so narrow the emitted validators to the protocol types.
// Protocol regression tests cover the compiler cases behind this boundary.
const envelopeValidator = WSOutboundEnvelope as GeneratedValidator<WSOutboundMessage>;
const sessionMessageValidators = SessionOutboundMessageValidators as Record<
  SessionOutboundMessage["type"],
  GeneratedValidator<SessionOutboundMessage>
>;

// The message validator reports paths relative to the message, nested issues included.
function underMessage(issue: z.core.$ZodIssue): z.core.$ZodIssue {
  const path = ["message", ...issue.path];
  switch (issue.code) {
    case "invalid_union":
      return issue.inclusive === false
        ? { ...issue, path }
        : { ...issue, path, errors: issue.errors.map((branch) => branch.map(underMessage)) };
    case "invalid_key":
    case "invalid_element":
      return { ...issue, path, issues: issue.issues.map(underMessage) };
    default:
      return { ...issue, path };
  }
}

function isClipboardResponse(message: unknown): boolean {
  return Boolean(
    message &&
    typeof message === "object" &&
    "type" in message &&
    typeof message.type === "string" &&
    message.type.includes(".clipboard."),
  );
}

function isGitToolsResponse(message: unknown): boolean {
  return (
    !!message &&
    typeof message === "object" &&
    "type" in message &&
    (message.type === "git.tools.read.response" || message.type === "git.tools.execute.response")
  );
}

function isPairedDeviceResponse(message: unknown): boolean {
  return (
    !!message &&
    typeof message === "object" &&
    "type" in message &&
    message.type === "paired.devices.response"
  );
}

function isManagerResponse(message: unknown): boolean {
  return (
    !!message &&
    typeof message === "object" &&
    "type" in message &&
    (message.type === "manager.response" || message.type === "manager.peer.response")
  );
}

function isHarnessExperimentResponse(message: unknown): boolean {
  return (
    !!message &&
    typeof message === "object" &&
    "type" in message &&
    (message.type === "harness_experiment_get_response" ||
      message.type === "harness_experiment_set_response")
  );
}

function isSidebarSyncResponse(message: unknown): boolean {
  return Boolean(
    message &&
    typeof message === "object" &&
    "type" in message &&
    message.type === "sidebar.sync.exchange.response",
  );
}

function isWorkspaceEnvironmentResponse(message: unknown): boolean {
  return Boolean(
    message &&
    typeof message === "object" &&
    "type" in message &&
    message.type === "workspace.environments.response",
  );
}

function isNativeBuildResponse(message: unknown): boolean {
  return Boolean(
    message &&
    typeof message === "object" &&
    "type" in message &&
    (message.type === "native.preview.control.response" ||
      message.type === "connected.build.response" ||
      message.type === "connected.build.watch" ||
      message.type === "native.artifact.export.response" ||
      message.type === "native.build.readiness.inspect.response" ||
      message.type === "native.build.readiness.cancel.response"),
  );
}

function requiresCanonicalResponseValidation(message: unknown): boolean {
  return (
    isClipboardResponse(message) ||
    isGitToolsResponse(message) ||
    isSidebarSyncResponse(message) ||
    isPairedDeviceResponse(message) ||
    isManagerResponse(message) ||
    isHarnessExperimentResponse(message) ||
    isWorkspaceEnvironmentResponse(message) ||
    isNativeBuildResponse(message)
  );
}

function validateRetainedResponse(input: unknown): ValidationResult<WSOutboundMessage> | null {
  // The installed AOT emitter stringifies boolean discriminator cases and omits strict
  // unknown-key checks, so these families keep the canonical Zod schema.
  if (
    input &&
    typeof input === "object" &&
    "type" in input &&
    input.type === "session" &&
    "message" in input
  ) {
    const message = input.message;
    if (
      message &&
      typeof message === "object" &&
      "type" in message &&
      message.type === "publish.local.response"
    ) {
      const parsed = LocalPublishResponseSchema.safeParse(message);
      if (!parsed.success) return { success: false, error: parsed.error };
    }
    if (
      message &&
      typeof message === "object" &&
      "type" in message &&
      message.type === "preview.viewer-app.response"
    ) {
      const parsed = ViewerAppResponseSchema.safeParse(message);
      if (!parsed.success) return { success: false, error: parsed.error };
    }
    if (requiresCanonicalResponseValidation(message)) {
      // Keep full canonical envelopes: strict keys, Git result refinements,
      // Manager/environment boolean guards, bounded sidebar/experiment data,
      // and native build byte/path refinements.
      // Other message families retain their existing generated validation.
      return SourceWSOutboundMessageSchema.safeParse(input);
    }
    if (isHarnessExperimentResponse(message)) {
      // Bounded experiment receipts must retain the strict metadata-only boundary.
      return SourceWSOutboundMessageSchema.safeParse(input);
    }
    if (isManagerResponse(message)) {
      // AOT stringifies boolean discriminator cases and omits strict unknown-key
      // checks. Keep the full canonical Manager envelope and result guards here.
      return SourceWSOutboundMessageSchema.safeParse(input);
    }
  }
  return null;
}

/**
 * Validates one daemon message. List elements with a variant this client does not know are
 * skipped and reported in `skipped`; see `unknown-variants.ts`.
 */
export function validateWSOutboundMessage(input: unknown): WireReadResult<WSOutboundMessage> {
  // Amble: the families below keep their strict canonical schema, so a value they do not know
  // rejects the whole message instead of dropping the element that holds it.
  const retained = validateRetainedResponse(input);
  if (retained?.success) return { success: true, data: retained.data, skipped: [] };
  if (retained) return { success: false, error: retained.error, unknownVariant: false };
  return safeParseSkippingUnknownVariants({ safeParse: validateExactly }, input);
}

function validateExactly(input: unknown): ValidationResult<WSOutboundMessage> {
  const envelope = envelopeValidator.safeParse(input);
  if (!envelope.success || envelope.data.type !== "session") {
    return envelope;
  }
  const message = envelope.data.message;
  const result = sessionMessageValidators[message.type].safeParse(message);
  if (!result.success) {
    return { success: false, error: new ZodRealError(result.error.issues.map(underMessage)) };
  }
  // Message validators return a new object when they apply defaults.
  if (result.data === message) {
    return envelope;
  }
  return { success: true, data: { ...envelope.data, message: result.data } };
}
