package org.amble.preview;

import java.net.URI;

/** A bounded page path within the private gateway's existing origin. */
final class PreviewPage {
  static boolean validPath(String path) {
    if (path == null || path.length() > 4096 || !path.startsWith("/") || path.startsWith("//")) return false;
    for (int i = 0; i < path.length(); i++) {
      char value = path.charAt(i);
      if (value <= 32 || value == 127 || value == '\\') return false;
    }
    return true;
  }

  static String url(String origin, String path) {
    if (!validPath(path)) throw new IllegalArgumentException("PREVIEW_ACCESS_DENIED");
    URI base = URI.create(origin);
    URI result = base.resolve(path);
    if (!base.getScheme().equals(result.getScheme()) || !base.getHost().equals(result.getHost())
        || base.getPort() != result.getPort() || result.getRawUserInfo() != null)
      throw new IllegalArgumentException("PREVIEW_ACCESS_DENIED");
    return result.toASCIIString();
  }
}
