import type { AgentRunOptions } from "../../../server/agent/agent-sdk-types.js";

/** Fields the host uses to admit and attribute one run; none may reach a provider session. */
export type HostOnlyRunOption =
  | "submittedAttachments"
  | "imageValidationSignal"
  | "imageInputOwnershipSignal"
  | "imageInputFiles"
  | "assertAdmissionCurrent"
  | "initializationAdmission"
  | "notificationSource"
  | "suppressRoutineCompletion"
  | "deferSystemNotifications"
  | "routingEntryBlocked"
  | "durableLocalOwner"
  | "managedGoalContinuation"
  | "goalUserRequest"
  | "personRequest"
  | "localOwnerRequest"
  | "personMessage"
  | "ownerMessage"
  | "goalHandoffStart"
  | "goalHandoffSummary"
  | "goalHandoffSource"
  | "assertGoalOriginCurrent"
  | "goalAuthorityForAgent"
  | "resolveHarnessExperiment"
  | "harnessExperiment"
  | "uploadedImages"
  | "allowReplace";

/**
 * Drops every host-only admission field, keeping the provider-facing run options. Destructuring is
 * deliberate: a present-but-undefined field must still be removed before it reaches the adapter.
 */
export function providerRunOptions<T extends AgentRunOptions>(
  options?: T & { uploadedImages?: unknown; allowReplace?: unknown },
): Omit<T, HostOnlyRunOption> | undefined {
  if (!options) return undefined;
  const {
    submittedAttachments: _submittedAttachments,
    resolveHarnessExperiment: _harnessAdmission,
    harnessExperiment: _harnessBinding,
    imageValidationSignal: _imageValidation,
    imageInputOwnershipSignal: _imageOwnership,
    imageInputFiles: _imageFiles,
    assertAdmissionCurrent: _admission,
    initializationAdmission: _initializationAdmission,
    notificationSource: _notificationSource,
    suppressRoutineCompletion: _suppressRoutineCompletion,
    deferSystemNotifications: _deferSystemNotifications,
    routingEntryBlocked: _routingEntryBlocked,
    durableLocalOwner: _durableLocalOwner,
    managedGoalContinuation: _managedGoalContinuation,
    goalUserRequest: _goalUserRequest,
    personRequest: _personRequest,
    localOwnerRequest: _localOwnerRequest,
    personMessage: _personMessage,
    ownerMessage: _ownerMessage,
    goalHandoffStart: _goalHandoffStart,
    goalHandoffSummary: _goalHandoffSummary,
    goalHandoffSource: _goalHandoffSource,
    assertGoalOriginCurrent: _goalOrigin,
    goalAuthorityForAgent: _goalAuthority,
    uploadedImages: _uploadedImages,
    allowReplace: _allowReplace,
    ...providerOptions
  } = options;
  return providerOptions;
}
