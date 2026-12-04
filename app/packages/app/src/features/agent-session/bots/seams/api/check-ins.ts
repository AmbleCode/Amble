// What check-ins found. Amble's check-ins are routines (`seams/api/routines.ts`) and report in their
// chats, so there is no separate list of items to read.
import type {
  CheckInItemPage,
  ListCheckInItemsParams,
} from "../../upstream/base/mobile/src/api/generated/model";

export async function listCheckInItems(
  _organizationId: string,
  _params?: ListCheckInItemsParams,
): Promise<CheckInItemPage> {
  return { checkInItems: [], nextCursor: null };
}
