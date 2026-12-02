/** Native WebView peer and transport policy shared by app and desktop viewers. */
export {
  nativePeerPage,
  parseNativePeerMessage,
  encodeNativePeerSignal,
  encodeNativePeerIce,
  encodeNativePeerInput,
} from "../native-peer";
export { createDesktopInputRoute } from "../input-route";
export { isLanActiveConnection, REMOTE_APP_LAN_REQUIRED_MESSAGE } from "../policy";
