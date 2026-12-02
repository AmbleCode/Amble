package org.amble.preview;

/**
 * Bounded retention of a device-access document after contact with the host is lost
 * (ADR-0019 addendum 2026-11-25). Holding never authorizes anything: host streams stay
 * closed until a fresh host status response restores the exact held generation.
 */
final class PreviewContactHold {
  /** Longest a document may be kept, measured from the first unanswered status check. */
  static final long LIMIT_MS = 60_000;
  /** A status check unanswered this long is treated as lost contact. */
  static final long UNANSWERED_MS = 10_000;
  private boolean held;
  private int generation;
  private long deadline;

  /**
   * Only an opted-in, on-screen document with device access, no learned denial and no owned
   * departure is kept. A picker or OS prompt has its own bounded retention and authorization.
   */
  static boolean eligible(boolean allowed, boolean deviceAccess, boolean onScreen, boolean accessLost,
      boolean departing) {
    return allowed && deviceAccess && onScreen && !accessLost && !departing;
  }

  void begin(int next, long lostAt) {
    held = true;
    generation = next;
    deadline = lostAt + LIMIT_MS;
  }

  boolean held() { return held; }

  long remaining(long now) { return held ? Math.max(0, deadline - now) : 0; }

  /** Ends the hold only for the current generation, before the deadline. */
  boolean restore(int candidate, long now) {
    if (!held || candidate != generation || now >= deadline) return false;
    held = false;
    return true;
  }

  void end() { held = false; }
}
