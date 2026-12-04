// Sign-ins a Bot saved for websites. They stay on the computer and are managed in Amble's own
// settings; a shared screen lists none and forgets none.
import type {
  ListSavedLoginsParams,
  SavedLoginCounts,
  SavedLoginPage,
} from "../../upstream/base/mobile/src/api/generated/model";
import { declined } from "../errors";

export async function listSavedLogins(
  _organizationId: string,
  _personId: string,
  _params?: ListSavedLoginsParams,
): Promise<SavedLoginPage> {
  return { savedLogins: [], passwordManager: false, nextCursor: null };
}

export async function getUnusableSavedLogins(_organizationId: string): Promise<SavedLoginCounts> {
  return { switchedOff: 0, removed: 0 };
}

export const deleteSavedLogin = declined("Forgetting a saved sign-in from this screen");
export const purgeSavedLogins = declined("Forgetting saved sign-ins from this screen");
