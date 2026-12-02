// HostRuntime owns connection lifetimes; importing its wake lifecycle must not
// load settings UI that subscribes back to HostRuntime.
export {
  clearHostWakeGrants,
  forgetHostWake,
  mountHostWakeSync,
  rearmHostWakeSync,
} from "../host-wake-registry";
