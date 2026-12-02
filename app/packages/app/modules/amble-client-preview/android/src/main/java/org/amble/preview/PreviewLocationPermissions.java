package org.amble.preview;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.pm.PackageManager;
import android.webkit.GeolocationPermissions;
import java.util.function.BooleanSupplier;

/** Native ask for each viewer before Android's location permission and WebView's grant. */
final class PreviewLocationPermissions {
  static final int REQUEST_CODE = 8744;
  private final Activity activity;
  private final PreviewLocationPolicy policy;
  private final BooleanSupplier interactive, alive, depart;
  private final Runnable denied, changed;
  private GeolocationPermissions.Callback callback;
  private String requested;
  private AlertDialog dialog;
  private int token;
  private boolean osRequestPending;

  PreviewLocationPermissions(Activity activity, String origin, BooleanSupplier interactive, BooleanSupplier alive,
      BooleanSupplier depart, Runnable denied, Runnable changed) {
    this.activity = activity;
    this.policy = new PreviewLocationPolicy(origin);
    this.interactive = interactive;
    this.alive = alive;
    this.depart = depart;
    this.denied = denied;
    this.changed = changed;
  }

  void request(String origin, GeolocationPermissions.Callback incoming) {
    int next = policy.begin(origin, interactive.getAsBoolean() && !osRequestPending, alive.getAsBoolean());
    // Never retained by WebView: this viewer remembers its own answer and nothing outlives it.
    if (next == PreviewLocationPolicy.REUSE) { incoming.invoke(origin, true, false); return; }
    if (next < 0) { incoming.invoke(origin, false, false); denied.run(); return; }
    token = next;
    callback = incoming;
    requested = origin;
    dialog = new AlertDialog.Builder(activity)
        .setTitle("Allow this preview to use this phone's location?")
        .setMessage("The preview can read your location until you leave it. Leaving closes the preview to stop access; a lost connection keeps it for up to 60 seconds. Unsaved input may be lost.")
        .setPositiveButton("Allow location", (view, button) -> {
          dialog = null;
          if (!policy.current(next, interactive.getAsBoolean())) { cancel(); return; }
          if (osAllowed()) { resume(); return; }
          if (!depart.getAsBoolean()) { cancel(); return; }
          osRequestPending = true;
          try {
            activity.requestPermissions(new String[] {Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, REQUEST_CODE);
          } catch (RuntimeException error) { osRequestPending = false; cancel(); }
        })
        .setNegativeButton("Deny", (view, button) -> cancel())
        .setOnCancelListener(view -> cancel()).create();
    dialog.show();
  }

  /** The OS prompt answered; the result is applied once the viewer is interactive again. */
  void permissionsResult() { osRequestPending = false; }

  void resume() {
    if (callback == null) return;
    if (!policy.grant(token, osAllowed(), interactive.getAsBoolean())) { cancel(); return; }
    GeolocationPermissions.Callback approved = callback;
    callback = null;
    approved.invoke(requested, true, false);
    changed.run();
  }

  /** WebView withdrew its own request; cancel answers it once and reports the refusal. */
  void hidden() { if (callback != null) cancel(); }

  void cancel() {
    policy.cancel();
    AlertDialog previousDialog = dialog;
    dialog = null;
    if (previousDialog != null) previousDialog.dismiss();
    GeolocationPermissions.Callback previous = callback;
    callback = null;
    if (previous != null) {
      try { previous.invoke(requested, false, false); } catch (RuntimeException closedRenderer) { /* Already cancelled by WebView. */ }
      denied.run();
    }
  }

  boolean granted() { return policy.granted(); }

  /** Android may grant approximate location only; either permission is enough to answer. */
  private boolean osAllowed() {
    return activity.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        || activity.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
  }
}
