// Organizations: Amble has none, so the person is in none and can make none.
import type {
  ListOrganizationsParams,
  OrganizationPage,
} from "../../upstream/base/mobile/src/api/generated/model";
import { declined } from "../errors";

export async function listOrganizations(
  _params?: ListOrganizationsParams,
): Promise<OrganizationPage> {
  return { organizations: [], canCreate: false, nextCursor: null };
}

export const createOrganization = declined("Organizations");
export const updateOrganization = declined("Organizations");
export const deleteOrganization = declined("Organizations");
export const updateOrganizationMember = declined("Organizations");
export const removeOrganizationMember = declined("Organizations");
export const createOrganizationInvitation = declined("Organizations");
export const cancelOrganizationInvitation = declined("Organizations");
export const acceptInvitation = declined("Organizations");
export const declineInvitation = declined("Organizations");
