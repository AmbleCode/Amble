// Asking for, and giving, a Bot access to an app. In Amble a Bot's apps are host access settings,
// changed only in the Bot's own settings where the person sees what they allow; nothing is asked or
// granted from a shared screen, so there are no requests to list.
import type {
  AppAccessRequestPage,
  ListAppAccessRequestsParams,
} from "../../upstream/base/mobile/src/api/generated/model";
import { declined } from "../errors";

export async function listAppAccessRequests(
  _organizationId: string,
  _params?: ListAppAccessRequestsParams,
): Promise<AppAccessRequestPage> {
  return { appAccessRequests: [], nextCursor: null };
}

export const createAppAccessRequest = declined("Asking for an app from this screen");
export const deleteAppAccessRequest = declined("Asking for an app from this screen");
export const approveAppAccessRequest = declined("Giving a Bot apps from this screen");
export const dismissAppAccessRequest = declined("Asking for an app from this screen");
