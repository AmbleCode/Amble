import type { PreviewAuthState } from "./contracts";
export function previewAuthMessage(state: PreviewAuthState, title: string): string {
  if (state.failureContext === "status")
    return "Could not check preview sign-in availability. Amble will check again.";
  switch (state.phase) {
    case "ready":
      return `${title} wants to sign in with ${state.providerLabel ?? "your account"}. Continue in this device's browser.`;
    case "waiting":
      return "Complete sign-in in this device's browser, then return here.";
    case "returning":
      return "Returning to the original app...";
    case "returned":
      return "Returned to the app. The app will check its sign-in result.";
    case "expired":
      return "Sign-in expired. Start sign-in again in the app.";
    case "cancelled":
      return "Sign-in cancelled. Start again in the app when ready.";
  }
  if (state.code === "PREVIEW_AUTH_BROWSER_BLOCKED")
    return "Your browser blocked the sign-in tab. Allow popups for Amble, then start sign-in again in the app.";
  if (state.code === "PREVIEW_AUTH_SETUP_REQUIRED")
    return "This app needs preview sign-in setup. Its owner must configure an app-owned sign-in helper.";
  if (state.code === "PREVIEW_AUTH_CHANGED" || state.code === "PREVIEW_AUTH_REPLAY")
    return "The original sign-in attempt is no longer available. Start sign-in again in the app.";
  if (state.code === "PREVIEW_DISCONNECTED" || state.code === "PREVIEW_CONNECTION_TIMEOUT")
    return "The preview disconnected during sign-in. Reconnect, then start sign-in again in the app.";
  return "Sign-in could not open or return to this preview. Start sign-in again in the app.";
}
