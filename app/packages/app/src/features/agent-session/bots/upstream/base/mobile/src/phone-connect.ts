// Stands in for connecting an app's account from the phone's browser. Amble signs in to nothing
// from these screens, so each step refuses and a press that reaches one shows why.
import type { ConnectSteps } from "./connect-app";

const REFUSED =
  "Connecting an app from here is not available in Amble. Add it in Amble's connection settings.";

export const PHONE_CONNECT: ConnectSteps = {
  start: async () => {
    throw new Error(REFUSED);
  },
  open: async () => ({ type: "cancel" }),
  confirm: async () => {
    throw new Error(REFUSED);
  },
};
