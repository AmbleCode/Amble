// Organizations: Amble has none, so the person is in none and can make none.
import type {
  ListOrganizationsParams,
  OrganizationPage,
} from "../../upstream/base/mobile/src/api/generated/model";

export async function listOrganizations(
  _params?: ListOrganizationsParams,
): Promise<OrganizationPage> {
  return { organizations: [], canCreate: false, nextCursor: null };
}
