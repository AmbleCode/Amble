export {
  openStreamLease,
  closeStreamLease,
  streamLeaseStatus,
  streamRequest,
} from "./transport.js";
export { DesktopStreamEngine } from "./engine.js";
export type {
  DesktopStreamEngineOptions,
  StreamCaptureEndReason,
  StreamCaptureHandle,
  StreamCapturePipeline,
  StreamCaptureStart,
  StreamSessionRetireReason,
} from "./engine.js";
export { StreamEngineBridge } from "./engine-bridge.js";
export type {
  EngineBridgeInbound,
  EngineBridgeOutbound,
  EngineBridgeSession,
  EngineCommandSink,
  EngineRegistration,
} from "./engine-bridge.js";
export { EngineCommandSinkAdapter } from "./engine-command-sink.js";
export { createWindowsInputSink, toWindowsInputCommand } from "./input-windows.js";
export type { WindowsInputCommand, WindowsInputSinkOptions } from "./input-windows.js";
export { WindowCapturePipeline, unavailableInputSink } from "./capture-window.js";
export type {
  CaptureInputSink,
  CaptureWindowChannel,
  CaptureWindowFactory,
  CaptureWindowHandle,
  WindowCapturePipelineOptions,
} from "./capture-window.js";
export { createElectronCaptureWindowFactory } from "./electron-capture-window.js";
export { createDesktopStreamHost } from "./desktop-stream-host.js";
export type { DesktopStreamHost, DesktopStreamHostOptions } from "./desktop-stream-host.js";
export {
  createCaptureTargetResolver,
  createCaptureTargetsResolver,
  matchCaptureTarget,
} from "./capture-targets.js";
export type {
  CaptureSourceDescriptor,
  ResolveCaptureTarget,
  ResolveCaptureTargets,
} from "./capture-targets.js";
export { applyRemotePlayoutDelay } from "./playout-delay.js";
export { createStreamRelayHostService } from "./host-service.js";
export type {
  StreamRelayBridgeSession,
  StreamRelayHostService,
  StreamRelayHostServiceOptions,
} from "./host-service.js";
export {
  registerStreamRelayIpc,
  STREAM_RELAY_FORWARD_COMMAND,
  STREAM_RELAY_MESSAGE_EVENT,
  STREAM_RELAY_START_COMMAND,
  STREAM_RELAY_STOP_COMMAND,
  STREAM_RELAY_UPDATE_COMMAND,
} from "./host-ipc.js";
export type { RegisterStreamRelayIpcOptions } from "./host-ipc.js";
export { StreamSourceRegistry } from "./source-registry.js";
export type { CaptureTarget, ConfiguredStreamApp } from "./source-registry.js";
