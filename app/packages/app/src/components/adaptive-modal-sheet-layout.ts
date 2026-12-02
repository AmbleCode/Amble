export interface AdaptiveModalSheetPresentationInput {
  compact: boolean;
  isWeb: boolean;
  webOverlay: boolean;
  isElectronHost: boolean;
}

/**
 * Presentation follows the compact form factor everywhere except the Electron
 * host renderer, the only document that carries resident preview guests. There
 * `webOverlay` keeps the card so it can paint above them. A preview webview or
 * plain browser has no resident guests, so its compact width keeps the sheet
 * and the device viewport switches presentation on the fly.
 */
export function presentsAsCompactSheet({
  compact,
  isWeb,
  webOverlay,
  isElectronHost,
}: AdaptiveModalSheetPresentationInput): boolean {
  if (!compact) return false;
  return !(isWeb && webOverlay && isElectronHost);
}
