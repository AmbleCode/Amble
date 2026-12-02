export { createStudioTransportBridge } from "./bridge";
export { createLocalStudioTransport } from "./local-transport";
export { assertLocalStudioTarget } from "./local-transport/index";
export type {
  SelectedStudioConnection,
  StudioBridgeDependencies,
  StudioTransportBridge,
} from "./bridge";
export { createStudioTransportFactory, studioTransportUrl } from "./browser";
export type { StudioBrowserTransportDependencies } from "./browser";
export type { StudioTransportIdentity, StudioTransportMessage, PostStudioMessage } from "./wire";
