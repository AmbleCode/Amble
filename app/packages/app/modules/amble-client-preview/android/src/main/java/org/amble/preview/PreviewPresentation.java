package org.amble.preview;

/** Client-local layout policy; no page rewriting or host authority. */
final class PreviewPresentation {
  static boolean supportsInsets(String version) {
    if (version == null) return false;
    int separator = version.indexOf('.');
    try {
      return Integer.parseInt(separator < 0 ? version : version.substring(0, separator)) >= 144;
    } catch (NumberFormatException ignored) {
      return false;
    }
  }

  static boolean fitted(boolean expanded, boolean keepContentInSafeArea) {
    return !expanded || keepContentInSafeArea;
  }
}
