package org.amble.preview;

import java.util.function.BooleanSupplier;

/** One exact native prompt outcome; dismissing/replacing a dialog is not Cancel. */
final class PreviewAuthenticationPrompt {
  private final String phase;
  private final BooleanSupplier current;
  private final Runnable continued, cancelled;
  private boolean consumed;

  PreviewAuthenticationPrompt(String phase, BooleanSupplier current, Runnable continued, Runnable cancelled) {
    this.phase = phase;
    this.current = current;
    this.continued = continued;
    this.cancelled = cancelled;
  }

  boolean cancelable() { return "ready".equals(phase) || "waiting".equals(phase); }

  void continueSignIn() {
    if (consumed || !"ready".equals(phase) || !current.getAsBoolean()) return;
    consumed = true;
    continued.run();
  }

  void cancel() {
    if (consumed || !cancelable() || !current.getAsBoolean()) return;
    consumed = true;
    cancelled.run();
  }
}
