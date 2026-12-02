package org.amble.preview;

import android.graphics.Rect;
import android.view.HapticFeedbackConstants;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;

/** Owns only the floating button's gesture and client-local position. */
final class PreviewFloatingControls implements View.OnTouchListener, View.OnLayoutChangeListener {
  private final View button;
  private final View parent;
  private final float slop;
  private final int margin;
  private boolean tracking, dragging, cancelled, disposed;
  private float downX, downY, startX, startY;
  private float horizontal = 1, vertical = 0;
  private int bottomInset;
  private float[] lastBounds;
  private final Runnable hold = this::beginDrag;
  private void beginDrag() {
    if (!tracking || cancelled || disposed || !button.isShown() || !button.hasWindowFocus()) return;
    dragging = true;
    button.setPressed(false);
    button.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
  }

  PreviewFloatingControls(View button, View parent) {
    this.button = button;
    this.parent = parent;
    slop = ViewConfiguration.get(button.getContext()).getScaledTouchSlop();
    margin = Math.round(12 * button.getResources().getDisplayMetrics().density);
    button.setOnTouchListener(this);
    button.addOnLayoutChangeListener(this);
    parent.addOnLayoutChangeListener(this);
  }

  boolean contains(float x, float y) {
    if (disposed || !button.isShown()) return false;
    int[] location = new int[2];
    button.getLocationOnScreen(location);
    return x >= location[0] && x < location[0] + button.getWidth()
      && y >= location[1] && y < location[1] + button.getHeight();
  }

  void setBottomInset(int inset) { bottomInset = inset; layout(); }

  private float[] bounds() {
    android.widget.FrameLayout.LayoutParams params = (android.widget.FrameLayout.LayoutParams)button.getLayoutParams();
    Rect visible = new Rect();
    parent.getWindowVisibleDisplayFrame(visible);
    int[] location = new int[2];
    parent.getLocationOnScreen(location);
    float bottom = parent.getHeight() - bottomInset;
    if (!visible.isEmpty()) bottom = Math.min(bottom, visible.bottom - location[1]);
    return new float[]{params.leftMargin, params.topMargin,
      Math.max(params.leftMargin, parent.getWidth() - params.rightMargin - button.getWidth()),
      Math.max(params.topMargin, bottom - margin - button.getHeight())};
  }

  private void layout() {
    if (disposed || parent.getWidth() == 0 || button.getWidth() == 0) return;
    float[] bounds = bounds();
    if (lastBounds != null && !java.util.Arrays.equals(bounds, lastBounds)) cancel();
    lastBounds = bounds;
    button.setTranslationX(bounds[0] + horizontal * (bounds[2] - bounds[0]) - button.getLeft());
    button.setTranslationY(bounds[1] + vertical * (bounds[3] - bounds[1]) - button.getTop());
  }

  private void move(float x, float y) {
    float[] bounds = bounds();
    float nextX = Math.max(bounds[0], Math.min(bounds[2], startX + x - downX));
    float nextY = Math.max(bounds[1], Math.min(bounds[3], startY + y - downY));
    if (bounds[2] > bounds[0]) horizontal = (nextX - bounds[0]) / (bounds[2] - bounds[0]);
    if (bounds[3] > bounds[1]) vertical = (nextY - bounds[1]) / (bounds[3] - bounds[1]);
    layout();
  }

  @Override public boolean onTouch(View view, MotionEvent event) {
    if (disposed) return false;
    int action = event.getActionMasked();
    if (action == MotionEvent.ACTION_DOWN) {
      cancel();
      tracking = true; cancelled = false;
      downX = event.getRawX(); downY = event.getRawY();
      startX = button.getX(); startY = button.getY();
      button.setPressed(true);
      button.postDelayed(hold, ViewConfiguration.getLongPressTimeout());
    } else if (tracking) {
      if (action == MotionEvent.ACTION_CANCEL || event.getPointerCount() != 1) {
        cancelled = true; dragging = false;
        button.removeCallbacks(hold); button.setPressed(false);
      } else if (action == MotionEvent.ACTION_MOVE) {
        if (dragging) move(event.getRawX(), event.getRawY());
        else if (Math.hypot(event.getRawX() - downX, event.getRawY() - downY) > slop) {
          cancelled = true; button.removeCallbacks(hold); button.setPressed(false);
        }
      } else if (action == MotionEvent.ACTION_UP) {
        boolean tap = !dragging && !cancelled
          && Math.hypot(event.getRawX() - downX, event.getRawY() - downY) <= slop;
        if (dragging) move(event.getRawX(), event.getRawY());
        cancel();
        if (tap) button.performClick();
      }
    }
    if (action == MotionEvent.ACTION_CANCEL) cancel();
    return true;
  }

  void cancel() {
    button.removeCallbacks(hold);
    tracking = false; dragging = false; cancelled = true;
    button.setPressed(false);
  }

  @Override public void onLayoutChange(View view, int l, int t, int r, int b, int oldL, int oldT, int oldR, int oldB) {
    if (l != oldL || t != oldT || r != oldR || b != oldB) cancel();
    layout();
  }

  void dispose() {
    cancel(); disposed = true;
    button.setOnTouchListener(null);
    button.removeOnLayoutChangeListener(this);
    parent.removeOnLayoutChangeListener(this);
  }
}
