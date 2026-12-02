package org.amble.preview;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.pm.PackageManager;
import android.webkit.PermissionRequest;
import java.util.ArrayList;
import java.util.function.BooleanSupplier;

/** Explicit per-viewer consent precedes OS permissions, including permissions Amble already holds. */
final class PreviewMediaPermissions {
  static final int REQUEST_CODE = 8742;
  private final Activity activity;
  private final PreviewMediaPolicy policy;
  private final BooleanSupplier active, depart;
  private final Runnable denied, changed, abandoned;
  private PermissionRequest request;
  private AlertDialog dialog;
  private int token;
  private boolean osRequestPending;
  private String[] selected;

  PreviewMediaPermissions(Activity activity, String origin, BooleanSupplier active, BooleanSupplier depart,
      Runnable abandoned, Runnable denied, Runnable changed) {
    this.activity = activity;
    this.policy = new PreviewMediaPolicy(origin);
    this.active = active;
    this.depart = depart;
    this.abandoned = abandoned;
    this.denied = denied;
    this.changed = changed;
  }

  void request(PermissionRequest incoming) {
    if (osRequestPending) { incoming.deny(); denied.run(); return; }
    String[] resources = incoming.getResources();
    int next = policy.begin(incoming.getOrigin().toString(), resources, active.getAsBoolean());
    if (next < 0) { incoming.deny(); denied.run(); return; }
    request = incoming;
    token = next;
    String[] labels = new String[resources.length];
    boolean[] choices = new boolean[resources.length];
    for (int index = 0; index < resources.length; index++) labels[index] = PreviewMediaPolicy.CAMERA.equals(resources[index]) ? "Camera" : "Microphone";
    android.widget.TextView notice = new android.widget.TextView(activity);
    notice.setText("Allow this preview app to use media?\n\nChoose access for this preview only. A lost connection keeps access for up to 60 seconds; leaving the preview closes it to stop capture, and unsaved input may be lost. Access stays with this preview while you answer a system prompt or choose a file.");
    int padding = (int)(20 * activity.getResources().getDisplayMetrics().density);
    notice.setPadding(padding, padding, padding, padding);
    dialog = new AlertDialog.Builder(activity)
        .setCustomTitle(notice)
        .setMultiChoiceItems(labels, choices, (view, index, checked) -> choices[index] = checked)
        .setPositiveButton("Allow selected", (view, button) -> {
          dialog = null;
          if (!policy.current(next, active.getAsBoolean())) { cancel(); return; }
          ArrayList<String> allowed = new ArrayList<>();
          for (int index = 0; index < resources.length; index++) if (choices[index]) allowed.add(resources[index]);
          selected = allowed.toArray(new String[0]);
          if (selected.length == 0) { cancel(); return; }
          ArrayList<String> missing = new ArrayList<>();
          for (String resource : selected) if (activity.checkSelfPermission(osPermission(resource)) != PackageManager.PERMISSION_GRANTED) missing.add(osPermission(resource));
          if (missing.isEmpty()) grant();
          else if (!depart.getAsBoolean()) cancel();
          else {
            osRequestPending = true;
            try { activity.requestPermissions(missing.toArray(new String[0]), REQUEST_CODE); }
            catch (RuntimeException error) { osRequestPending = false; abandoned.run(); cancel(); }
          }
        })
        .setNegativeButton("Deny", (view, button) -> cancel())
        .setOnCancelListener(view -> cancel()).create();
    dialog.show();
  }

  /** The OS prompt answered; the result is applied once the viewer is interactive again. */
  void permissionsResult() { osRequestPending = false; }

  void resume() { grant(); }

  private void grant() {
    if (request == null || selected == null) return;
    ArrayList<String> allowed = new ArrayList<>();
    for (String resource : selected) if (activity.checkSelfPermission(osPermission(resource)) == PackageManager.PERMISSION_GRANTED) allowed.add(resource);
    String[] resources = allowed.toArray(new String[0]);
    if (!policy.grant(token, resources, active.getAsBoolean())) { cancel(); return; }
    PermissionRequest approved = request;
    request = null;
    selected = null;
    approved.grant(resources);
    changed.run();
  }

  void cancelled(PermissionRequest incoming) {
    if (incoming == request) { request = null; cancel(); denied.run(); }
  }

  void cancel() {
    policy.cancel();
    AlertDialog previousDialog = dialog;
    dialog = null;
    if (previousDialog != null) previousDialog.dismiss();
    PermissionRequest previousRequest = request;
    request = null;
    if (previousRequest != null) {
      try { previousRequest.deny(); } catch (RuntimeException closedRenderer) { /* Already cancelled by WebView. */ }
      denied.run();
    }
    selected = null;
  }

  boolean hasGrantedMedia() { return policy.hasGrantedMedia(); }

  private static String osPermission(String resource) {
    return PreviewMediaPolicy.CAMERA.equals(resource) ? Manifest.permission.CAMERA : Manifest.permission.RECORD_AUDIO;
  }
}
