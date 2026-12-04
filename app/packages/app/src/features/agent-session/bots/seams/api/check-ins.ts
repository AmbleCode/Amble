// What check-ins found. Amble's check-ins are routines (`seams/api/routines.ts`) and report in their
// chats, so there is no separate list of items to read.
import type {
  CheckInItemPage,
  ListCheckInItemsParams,
} from "../../upstream/base/mobile/src/api/generated/model";
import { declined } from "../errors";

export async function listCheckInItems(
  _organizationId: string,
  _params?: ListCheckInItemsParams,
): Promise<CheckInItemPage> {
  return { checkInItems: [], nextCursor: null };
}

// Check-ins are routines in Amble; their writes go through the routine seams. Items a check-in found
// are not listed, so there is nothing to start, hand over or hide.
export const createCheckIn = declined("Check-ins here (use routines)");
export const updateCheckIn = declined("Check-ins here (use routines)");
export const deleteCheckIn = declined("Check-ins here (use routines)");
export const runCheckIn = declined("Check-ins here (use routines)");
export const startCheckInItem = declined("Check-in items");
export const workOnCheckInItem = declined("Check-in items");
export const dismissCheckInItem = declined("Check-in items");
