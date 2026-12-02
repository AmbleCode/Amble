package org.amble.preview;

/** Ask-first location for exactly one viewer. Nothing is persisted or shared between viewers. */
final class PreviewLocationPolicy {
  static final int DENY = -1, REUSE = 0;
  private final String origin;
  private int generation;
  private boolean pending;
  private boolean granted;

  PreviewLocationPolicy(String origin) { this.origin = origin; }

  /**
   * REUSE answers a page that this viewer already allowed. A positive token needs a new
   * consent prompt, which requires an interactive viewer.
   */
  int begin(String candidate, boolean canPrompt, boolean canReuse) {
    if (!PreviewMediaPolicy.sameOrigin(origin, candidate)) return DENY;
    if (granted) return canReuse ? REUSE : DENY;
    if (!canPrompt || pending) return DENY;
    pending = true;
    return ++generation;
  }

  boolean current(int token, boolean active) { return active && pending && token == generation; }

  boolean grant(int token, boolean allowed, boolean active) {
    if (!allowed || !current(token, active)) return false;
    pending = false;
    granted = true;
    return true;
  }

  void cancel() { generation++; pending = false; }
  boolean granted() { return granted; }
}
