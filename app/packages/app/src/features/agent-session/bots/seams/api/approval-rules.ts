// Rules set for everybody in an organization. Amble has one person, so there are none, and none
// can be made or translated.
import type {
  ApprovalRulePage,
  ApprovalSettings,
  ListApprovalRulesParams,
} from "../../upstream/base/mobile/src/api/generated/model";
import { declined } from "../errors";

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

export const updateApprovalSettings = declined("Organization approval rules");
export const createApprovalRule = declined("Organization approval rules");
export const updateApprovalRule = declined("Organization approval rules");
export const deleteApprovalRule = declined("Organization approval rules");
export const translateApprovalRules = declined("Plain-language approval rules");
export const replayApprovalRules = declined("Plain-language approval rules");
export const batchCreateApprovalRules = declined("Organization approval rules");
