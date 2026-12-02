/** Account authority for feature adapters; no account UI or credentials in events. */
import { getAccountSessionGeneration } from "../runtime";
import { subscribeAccountSession } from "../session-events";

export {
  getAccountBridge,
  getAccountAccessToken,
  getAccountSessionGeneration,
  isAccountSessionCurrent,
} from "../runtime";
export { subscribeAccountSession } from "../session-events";

/** An operation retains this proof until its final authority commit or denial. */
export function captureAccountSessionScope() {
  let generation = getAccountSessionGeneration();
  let retired = false;
  let released = false;
  const unsubscribe = subscribeAccountSession((reason) => {
    if (reason === "initial-discovery") generation = getAccountSessionGeneration();
    else retired = true;
  });
  return {
    isCurrent: () => !released && !retired && generation === getAccountSessionGeneration(),
    release() {
      if (released) return;
      released = true;
      unsubscribe();
    },
  };
}
export { requestAccountStatus, subscribeAccountStatusTicks } from "./status-poll";
