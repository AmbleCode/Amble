package org.amble.preview;

/**
 * One bounded departure that the viewer itself started: a system file picker, the camera app
 * or an OS permission prompt. Anything else that hides the viewer is ordinary leaving.
 */
final class PreviewDeparture {
  static final long LIMIT_MS = 180_000;
  private boolean pending;
  private long deadline;

  boolean begin(long now) {
    if (pending) return false;
    pending = true;
    deadline = now + LIMIT_MS;
    return true;
  }

  boolean pending() { return pending; }

  boolean active(long now) { return pending && now < deadline; }

  boolean expired(long now) { return pending && now >= deadline; }

  void end() { pending = false; }
}
