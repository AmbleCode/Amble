package org.amble.preview;

import java.net.URI;
import java.util.HashSet;
import java.util.Set;

/** Native request lifetime and exact-origin policy; contains no app-global permission cache. */
final class PreviewMediaPolicy {
  static final String CAMERA = "android.webkit.resource.VIDEO_CAPTURE";
  static final String MICROPHONE = "android.webkit.resource.AUDIO_CAPTURE";
  private final String origin;
  private int generation;
  private boolean pending;
  private boolean granted;
  private final Set<String> requested = new HashSet<>();

  PreviewMediaPolicy(String origin) { this.origin = origin; }

  int begin(String candidate, String[] resources, boolean active) {
    if (!active || pending || !sameOrigin(origin, candidate) || resources == null || resources.length < 1 || resources.length > 2) return -1;
    Set<String> next = new HashSet<>();
    for (String resource : resources) {
      if ((!CAMERA.equals(resource) && !MICROPHONE.equals(resource)) || !next.add(resource)) return -1;
    }
    requested.clear();
    requested.addAll(next);
    pending = true;
    return ++generation;
  }

  boolean current(int token, boolean active) { return active && pending && token == generation; }

  boolean grant(int token, String[] resources, boolean active) {
    if (!current(token, active) || resources == null || resources.length == 0) return false;
    for (String resource : resources) if (!requested.contains(resource)) return false;
    pending = false;
    requested.clear();
    granted = true;
    return true;
  }

  void cancel() { generation++; pending = false; requested.clear(); }
  boolean hasGrantedMedia() { return granted; }

  static boolean sameOrigin(String expected, String candidate) {
    try {
      URI allowed = new URI(expected), actual = new URI(candidate);
      String path = actual.getPath();
      return "https".equals(actual.getScheme()) && actual.getHost() != null
          && actual.getHost().equals(allowed.getHost()) && actual.getPort() == allowed.getPort()
          && actual.getUserInfo() == null && actual.getQuery() == null && actual.getFragment() == null
          && (path == null || path.isEmpty() || "/".equals(path));
    } catch (Exception invalid) { return false; }
  }
}
