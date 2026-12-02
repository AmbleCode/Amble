import type { SongKnowledgeSnapshot } from "@getpaseo/protocol/song-knowledge";
import type { BotsKnowledgeKey } from "./strings";

/** The code a host reports when it cannot read conversation state, so it cannot enroll anyone. */
export const ENROLLMENT_UNAVAILABLE_CODE = "SONG_KNOWLEDGE_ENROLLMENT_UNAVAILABLE";

export type LearningStatusKind =
  | "loading"
  | "unavailable"
  | "host-cannot-enroll"
  | "off-enrolled"
  | "off-late"
  | "not-enrolled"
  | "enrolled";

export interface LearningStatusView {
  kind: LearningStatusKind;
  headline: BotsKnowledgeKey;
  detail: BotsKnowledgeKey | null;
  /** A code to show beside the plain reason, when there is a real one. */
  code: string | null;
  /** Only a brand-new empty conversation can enroll, so these states offer to start one. */
  canStartNew: boolean;
}

/**
 * One honest reading of where this conversation stands. Enrollment is fixed when the conversation
 * first binds, so "off" or "not enrolled" on an existing conversation never fixes itself and the
 * status says so instead of asking the person to flip a switch that cannot help.
 */
export function learningStatusView(
  snapshot: SongKnowledgeSnapshot | null,
  error: string | null,
): LearningStatusView {
  if (error === ENROLLMENT_UNAVAILABLE_CODE)
    return {
      kind: "host-cannot-enroll",
      headline: "learningHostHeadline",
      detail: "learningHostDetail",
      code: error,
      canStartNew: false,
    };
  if (!snapshot)
    return error
      ? {
          kind: "unavailable",
          headline: "learningUnavailableHeadline",
          detail: "learningUnavailableDetail",
          code: error,
          canStartNew: false,
        }
      : {
          kind: "loading",
          headline: "learningLoading",
          detail: null,
          code: null,
          canStartNew: false,
        };
  const binding = snapshot.binding;
  const enrolled = !!binding?.enrollment.enabled;
  if (
    binding?.policy.learning &&
    !enrolled &&
    binding.enrollment.epoch === null &&
    binding.enrollment.sequence === null
  )
    return {
      kind: "host-cannot-enroll",
      headline: "learningHostHeadline",
      detail: "learningHostDetail",
      code: ENROLLMENT_UNAVAILABLE_CODE,
      canStartNew: false,
    };
  if (!binding?.policy.learning)
    return enrolled
      ? {
          kind: "off-enrolled",
          headline: "learningOffHeadline",
          detail: "learningOffEnrolledDetail",
          code: null,
          canStartNew: false,
        }
      : {
          kind: "off-late",
          headline: "learningOffHeadline",
          detail: "learningOffLateDetail",
          code: null,
          canStartNew: true,
        };
  if (!enrolled)
    return {
      kind: "not-enrolled",
      headline: "learningNotEnrolledHeadline",
      detail: "learningNotEnrolledDetail",
      code: null,
      canStartNew: true,
    };
  return {
    kind: "enrolled",
    headline: "learningEnrolledHeadline",
    detail: null,
    code: null,
    canStartNew: false,
  };
}
