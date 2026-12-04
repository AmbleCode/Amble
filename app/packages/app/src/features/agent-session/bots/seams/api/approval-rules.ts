// Rules set for everybody in an organization. Amble has one person, so there are none.
import type {
  ApprovalRulePage,
  ApprovalSettings,
  ListApprovalRulesParams,
} from "../../upstream/base/mobile/src/api/generated/model";

export async function getApprovalSettings(_organizationId: string): Promise<ApprovalSettings> {
  return {
    enforceAutoReview: false,
    customRulesEnabled: false,
    hostCommandsCap: "ask",
    actionKinds: {},
  };
}

export async function listApprovalRules(
  _organizationId: string,
  _params?: ListApprovalRulesParams,
): Promise<ApprovalRulePage> {
  return { approvalRules: [], nextCursor: null };
}
