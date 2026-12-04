// Places outside Amble a Bot posts to (an organization's channels): declined, so there are none.
import type {
  DestinationPage,
  ListDestinationsParams,
} from "../../upstream/base/mobile/src/api/generated/model";

export async function listDestinations(
  _organizationId: string,
  _personId: string,
  _params?: ListDestinationsParams,
): Promise<DestinationPage> {
  return { destinations: [], nextCursor: null };
}
