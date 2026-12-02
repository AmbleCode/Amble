package org.amble.preview;

import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;
import java.util.function.Function;

/** UI-free rules for a preview's file input: what it asks for and which results it may receive. */
final class PreviewFilePolicy {
  static final int NONE = 0, PHOTO = 1, VIDEO = 2, EITHER = 3;
  static final int MAX_FILES = 20;
  private static final String ANY = "*/*";

  /** A camera is offered only for an explicit capture input, and only when this app may use one. */
  static int capture(boolean captureRequested, String[] accept, boolean cameraAvailable) {
    if (!captureRequested || !cameraAvailable) return NONE;
    boolean any = false, image = false, video = false;
    for (String entry : entries(accept)) {
      any = true;
      if (entry.startsWith("image/") || entry.matches("\\.(jpe?g|png|heic|heif|webp|gif)")) image = true;
      if (entry.startsWith("video/") || entry.matches("\\.(mp4|mov|webm|3gp|m4v)")) video = true;
    }
    if (!any) return PHOTO;
    if (image && video) return EITHER;
    if (image) return PHOTO;
    return video ? VIDEO : NONE;
  }

  /** Picker filter. Anything unrecognized widens to every type; the user still chooses the file. */
  static String[] mimeTypes(String[] accept, Function<String, String> extensionType) {
    Set<String> types = new LinkedHashSet<>();
    for (String entry : entries(accept)) {
      String type = entry.startsWith(".") ? extensionType.apply(entry.substring(1)) : entry;
      if (type == null || !type.matches("[a-z0-9.+-]+/([a-z0-9.+-]+|\\*)") || types.size() >= MAX_FILES)
        return new String[] {ANY};
      types.add(type);
    }
    return types.isEmpty() ? new String[] {ANY} : types.toArray(new String[0]);
  }

  /** True when the system photo picker can serve the whole request. */
  static boolean mediaOnly(String[] types) {
    for (String type : types) if (!type.startsWith("image/") && !type.startsWith("video/")) return false;
    return types.length > 0;
  }

  /** The single photo-picker filter, or null for photos and videos together. */
  static String photoType(String[] types) {
    if (types.length == 1) return types[0];
    boolean images = true, videos = true;
    for (String type : types) {
      images &= type.startsWith("image/");
      videos &= type.startsWith("video/");
    }
    return images ? "image/*" : videos ? "video/*" : null;
  }

  /** A camera result is handed to the page only when the camera reported success and wrote bytes. */
  static boolean usableCapture(boolean resultOk, long bytes) { return resultOk && bytes > 0; }

  /**
   * A picker is another app. It may only hand back content it owns: a file path or one of
   * Amble's own providers would let it put private app data into the preview.
   */
  static boolean trustedResult(String scheme, String authority, String applicationId) {
    if (!"content".equals(scheme) || authority == null || authority.isEmpty()) return false;
    String name = authority.substring(authority.lastIndexOf('@') + 1);
    return !name.isEmpty() && !name.equals(applicationId) && !name.startsWith(applicationId + ".");
  }

  private static String[] entries(String[] accept) {
    java.util.List<String> result = new java.util.ArrayList<>();
    if (accept != null) {
      for (String group : accept) {
        if (group == null) continue;
        for (String entry : group.split(",")) {
          String value = entry.trim().toLowerCase(Locale.ROOT);
          if (!value.isEmpty()) result.add(value);
        }
      }
    }
    return result.toArray(new String[0]);
  }
}
