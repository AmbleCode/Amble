export { RemoteDesktopSection } from "./desktop";
export { RemoteAppsSection } from "./launcher";
export { RemoteAppViewer } from "./viewer";
export { isSpecificAppStreamAvailable, REMOTE_APP_IOS_V1_MESSAGE } from "./policy";
export { RemotePreviewToolbar, RemotePreviewNotice, previewStyles } from "./preview-toolbar";
export { useRemoteViewingStatus } from "./viewing-store";
export { attachPointerInput, attachDesktopPointerInput } from "./pointer-input";
export type { DesktopPointerMode } from "./pointer-mode";
export { attachKeyboardInput } from "./keyboard-input";
export {
  createWebRtcPeer,
  applyRemoteSignal,
  toStreamCandidate,
  sanitizeInboundVideoStats,
  nativeStatsSanitizerSource,
  nativeStatsReaderSource,
} from "./signals";
export type {
  RemotePeer,
  RemoteInboundVideoStats,
  RemoteStatsLike,
  RemoteStatsRoute,
  RemoteVideoCodec,
  RemoteVideoEngineKind,
} from "./signals";
export { readStreamQuality, startStreamQualityMonitor } from "./stream-quality";
export type {
  StreamQualityMetrics,
  StreamQualityUpdate,
  StreamQualityWarning,
} from "./stream-quality";
export {
  createFreshnessDriver,
  nativeFreshnessMonitorSource,
  nextFreshnessState,
  readFreshnessSample,
  resolveFreshnessLimits,
  startPlaybackFreshnessMonitor,
} from "./playback-freshness";
export type {
  FreshnessDecision,
  FreshnessLimits,
  FreshnessReason,
  FreshnessState,
  PlaybackFreshnessSample,
  PlaybackFreshnessStatus,
  PlaybackFreshnessUpdate,
} from "./playback-freshness";
export { applyLocalStreamPlayback, streamHasAudio } from "./stream-playback";

export { StreamAppIcon, useStreamAppSources } from "./catalog";
export { createDesktopInputRoute } from "./input-route";
