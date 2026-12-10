// A Bot's promise to come back to something later. Amble keeps those as routines and Bot
// responsibilities, cancelled where they are shown; none is cancelled from here.
import { declined } from "../errors";

export const cancelFollowUp = declined("Cancelling a follow-up from this screen");
