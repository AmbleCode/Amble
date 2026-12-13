// What shared screens may call for approvals and questions. Reads are the seam's own. Each answer
// takes the person's last press on a kit control, once: an answer sent from an effect, a timer or
// copied rule logic carries no press and is refused before it reaches a host.
import type {
  Approval,
  DecideApprovalRequest,
  QuestionAnswer,
  RespondToQuestionRequest,
} from "../../upstream/base/mobile/src/api/generated/model";
import * as seam from "../api/approvals";
import { takePersonPress } from "../person";

export * from "../api/approvals";

/** Sends the person's decision on one approval, with the press that sent it. */
export function decideApproval(
  organizationId: string,
  personId: string,
  approvalId: string,
  request: DecideApprovalRequest,
): Promise<Approval> {
  return seam.decideApproval(organizationId, personId, approvalId, request, takePersonPress());
}

/** Sends the person's typed answer to a question, with the press that sent it. */
export function respondToQuestion(
  organizationId: string,
  personId: string,
  questionId: string,
  request: RespondToQuestionRequest,
): Promise<QuestionAnswer> {
  return seam.respondToQuestion(organizationId, personId, questionId, request, takePersonPress());
}

/** Dismisses a question, with the press that dismissed it. */
export function dismissQuestion(
  organizationId: string,
  personId: string,
  questionId: string,
): Promise<void> {
  return seam.dismissQuestion(organizationId, personId, questionId, takePersonPress());
}
