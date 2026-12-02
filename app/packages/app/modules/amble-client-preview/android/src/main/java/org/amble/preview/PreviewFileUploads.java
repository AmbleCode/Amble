package org.amble.preview;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ProviderInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.webkit.MimeTypeMap;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient.FileChooserParams;
import androidx.core.content.FileProvider;
import java.io.File;
import java.util.ArrayList;
import java.util.UUID;
import java.util.function.BooleanSupplier;

/**
 * One file input at a time: Amble consent first, then a system picker or the camera app. The
 * page receives only what the user chose; no storage permission is used.
 */
final class PreviewFileUploads {
  static final int PICK = 8745, CAPTURE = 8746, CAMERA_PERMISSION = 8747;
  private static final String DIRECTORY = "amble-preview-capture";

  /** The viewer's departure owner. */
  interface Host {
    boolean depart();
    void returned(Runnable deliver);
    void abandoned();
    /** "warning" for a refusal, "error" for a transfer that could not be completed. */
    void diagnostic(String level);
  }

  private final Activity activity;
  private final BooleanSupplier interactive;
  private final Host host;
  private ValueCallback<Uri[]> reply;
  private AlertDialog dialog;
  private int waiting;
  private boolean multiple, record;
  private String[] types;
  private File captureFile;
  private Uri captureUri;

  PreviewFileUploads(Activity activity, BooleanSupplier interactive, Host host) {
    this.activity = activity;
    this.interactive = interactive;
    this.host = host;
    deleteCaptures();
  }

  void request(ValueCallback<Uri[]> incoming, FileChooserParams params) {
    int mode = params.getMode();
    if (!interactive.getAsBoolean() || reply != null
        || (mode != FileChooserParams.MODE_OPEN && mode != FileChooserParams.MODE_OPEN_MULTIPLE)) {
      incoming.onReceiveValue(null);
      host.diagnostic("warning");
      return;
    }
    reply = incoming;
    multiple = mode == FileChooserParams.MODE_OPEN_MULTIPLE;
    String[] accept = params.getAcceptTypes();
    types = PreviewFilePolicy.mimeTypes(accept, extension -> MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension));
    int camera = PreviewFilePolicy.capture(params.isCaptureEnabled(), accept, cameraAvailable());
    AlertDialog.Builder builder = new AlertDialog.Builder(activity)
        .setNegativeButton("Cancel", (view, button) -> refuse())
        .setOnCancelListener(view -> refuse());
    if (camera == PreviewFilePolicy.NONE) {
      builder.setTitle("Give this preview a file from this phone?")
          .setMessage("Only what you choose now is given to this preview, which can upload it. Amble asks every time.")
          .setPositiveButton(multiple ? "Choose files" : "Choose file", (view, button) -> pick(incoming));
    } else {
      builder.setTitle("Allow this preview to use the camera?")
          .setMessage("The photo or video you take is given to this preview, which can upload it. Video includes sound. Amble asks every time.")
          .setPositiveButton(camera == PreviewFilePolicy.VIDEO ? "Record video" : "Take photo",
              (view, button) -> camera(incoming, camera == PreviewFilePolicy.VIDEO));
      if (camera == PreviewFilePolicy.EITHER)
        builder.setNeutralButton("Record video", (view, button) -> camera(incoming, true));
    }
    dialog = builder.create();
    dialog.show();
  }

  /** The F-Droid build removes the camera permission, so it never offers a camera here. */
  private boolean cameraAvailable() {
    if (!activity.getPackageManager().hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)) return false;
    try {
      PackageInfo info = activity.getPackageManager().getPackageInfo(activity.getPackageName(), PackageManager.GET_PERMISSIONS);
      if (info.requestedPermissions != null)
        for (String permission : info.requestedPermissions)
          if (Manifest.permission.CAMERA.equals(permission)) return true;
      return false;
    } catch (PackageManager.NameNotFoundException error) { return false; }
  }

  private boolean current(ValueCallback<Uri[]> owner) { return reply == owner && interactive.getAsBoolean(); }

  private void pick(ValueCallback<Uri[]> owner) {
    dialog = null;
    if (!current(owner)) { refuse(); return; }
    Intent intent = null;
    if (Build.VERSION.SDK_INT >= 33 && PreviewFilePolicy.mediaOnly(types)) {
      intent = new Intent(MediaStore.ACTION_PICK_IMAGES);
      String type = PreviewFilePolicy.photoType(types);
      if (type != null) intent.setType(type);
      if (multiple) intent.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, Math.min(PreviewFilePolicy.MAX_FILES, MediaStore.getPickImagesMaxLimit()));
      if (intent.resolveActivity(activity.getPackageManager()) == null) intent = null;
    }
    if (intent == null) {
      intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
      intent.setType(types.length == 1 ? types[0] : "*/*");
      if (types.length > 1) intent.putExtra(Intent.EXTRA_MIME_TYPES, types);
      intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple);
    }
    launch(intent, PICK);
  }

  private void camera(ValueCallback<Uri[]> owner, boolean video) {
    dialog = null;
    if (!current(owner)) { refuse(); return; }
    record = video;
    if (activity.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) { capture(); return; }
    if (!host.depart()) { refuse(); return; }
    waiting = CAMERA_PERMISSION;
    try { activity.requestPermissions(new String[] {Manifest.permission.CAMERA}, CAMERA_PERMISSION); }
    catch (RuntimeException error) { waiting = 0; host.abandoned(); fail(); }
  }

  void permissionsResult() {
    if (waiting != CAMERA_PERMISSION) return;
    waiting = 0;
    host.returned(() -> {
      if (reply == null) return;
      if (activity.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED && interactive.getAsBoolean()) capture();
      else refuse();
    });
  }

  private void capture() {
    try {
      File directory = new File(activity.getCacheDir(), DIRECTORY);
      if (!directory.isDirectory() && !directory.mkdirs()) { fail(); return; }
      captureFile = new File(directory, UUID.randomUUID() + (record ? ".mp4" : ".jpg"));
      captureUri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".amble-preview-capture", captureFile);
      Intent intent = new Intent(record ? MediaStore.ACTION_VIDEO_CAPTURE : MediaStore.ACTION_IMAGE_CAPTURE);
      intent.putExtra(MediaStore.EXTRA_OUTPUT, captureUri);
      intent.setClipData(ClipData.newRawUri("", captureUri));
      intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
      launch(intent, CAPTURE);
    } catch (IllegalArgumentException error) { fail(); }
  }

  private void launch(Intent intent, int code) {
    if (!host.depart()) { refuse(); return; }
    waiting = code;
    try { activity.startActivityForResult(intent, code); }
    catch (RuntimeException unavailable) { waiting = 0; host.abandoned(); fail(); }
  }

  void result(int code, int result, Intent data) {
    if ((code != PICK && code != CAPTURE) || code != waiting) return;
    waiting = 0;
    boolean ok = result == Activity.RESULT_OK;
    Uri[] chosen = null;
    boolean broken = false;
    if (ok && code == CAPTURE) {
      if (captureUri != null && PreviewFilePolicy.usableCapture(true, captureFile == null ? 0 : captureFile.length()))
        chosen = new Uri[] {captureUri};
      else broken = true;
    } else if (ok) {
      chosen = chosen(data);
      broken = chosen == null;
    }
    Uri[] selected = chosen;
    boolean failed = broken;
    // The page receives the files only after the viewer is authorized and interactive again.
    if (code == CAPTURE && reply == null) cleanCapture();
    host.returned(() -> {
      if (reply == null) return;
      if (failed) host.diagnostic("error");
      deliver(selected);
    });
  }

  /** All chosen files, or null when any of them may not be handed to the page. */
  private Uri[] chosen(Intent data) {
    if (data == null) return null;
    ArrayList<Uri> uris = new ArrayList<>();
    ClipData clip = data.getClipData();
    if (clip != null) for (int index = 0; index < clip.getItemCount(); index++) uris.add(clip.getItemAt(index).getUri());
    else uris.add(data.getData());
    if (uris.isEmpty() || uris.size() > (multiple ? PreviewFilePolicy.MAX_FILES : 1)) return null;
    for (Uri uri : uris) {
      if (uri == null || !PreviewFilePolicy.trustedResult(uri.getScheme(), uri.getAuthority(), activity.getPackageName())) return null;
      String authority = uri.getAuthority();
      ProviderInfo provider = activity.getPackageManager().resolveContentProvider(authority.substring(authority.lastIndexOf('@') + 1), 0);
      if (provider != null && activity.getPackageName().equals(provider.packageName)) return null;
    }
    return uris.toArray(new Uri[0]);
  }

  private void deliver(Uri[] files) {
    ValueCallback<Uri[]> owner = reply;
    reply = null;
    if (owner != null) owner.onReceiveValue(files);
    if (files == null) cleanCapture();
  }

  /** A cancelled or failed camera result must not leave its private copy in the cache. */
  private void cleanCapture() {
    if (captureFile != null) captureFile.delete();
    captureFile = null; captureUri = null;
  }

  private void refuse() { end("warning"); }
  private void fail() { end("error"); }

  private void end(String level) {
    AlertDialog previous = dialog;
    dialog = null;
    if (previous != null) { previous.setOnCancelListener(null); previous.dismiss(); }
    if (reply == null) return;
    host.diagnostic(level);
    deliver(null);
  }

  /** Lifecycle withdrawal: close our picker if it is open and answer the page with nothing. */
  void cancel() {
    int open = waiting;
    waiting = 0;
    if (open == PICK || open == CAPTURE) activity.finishActivity(open);
    if (open == CAPTURE) cleanCapture();
    refuse();
  }

  void dispose() { cancel(); deleteCaptures(); }

  private void deleteCaptures() {
    File[] files = new File(activity.getCacheDir(), DIRECTORY).listFiles();
    if (files != null) for (File file : files) file.delete();
  }
}
