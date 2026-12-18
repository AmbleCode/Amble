import { nativeTrackpadPointerSource } from "./pointer-mode";
import { nativeWheelStepperSource } from "./native-wheel-source";
/** Input for the authored WebView page. It contains no remote source or storage. */
export const NATIVE_CONTROL_INPUT_SCRIPT = `
  ${nativeTrackpadPointerSource()}
  var desktopPointerMode = "direct", pointerModeRevision = -1;
  var inputActive = true;
  var pressedKeys = new Map();
  var pressed = false;
  var lastPoint = null;
  var activeButton = "left";
  var touchStart = null;
  var lastTap = null;
  var pendingMove = null;
  var moveFrame = null;
  var trackpad = createTrackpadPointer(sendInput, function(event) {
    pendingMove = event;
    if (moveFrame === null) moveFrame = requestAnimationFrame(flushMove);
  }, cancelMove);
  window.ambleSetDesktopTrackpadSensitivity = function(scale) { trackpad.setSensitivity(scale); };
  window.ambleSetDesktopPointerMode = function(mode, revision) {
    if (revision === undefined) revision = pointerModeRevision + 1;
    if ((mode !== "direct" && mode !== "trackpad") || !Number.isSafeInteger(revision) || revision <= pointerModeRevision) return false;
    pointerModeRevision = revision;
    if (mode === desktopPointerMode) return true;
    trackpad.release();
    clearTouch();
    lastTap = null;
    releasePointer({ pointerId: -1 });
    desktopPointerMode = mode;
    return true;
  };
  window.ambleDesktopTrackpadRightClick = function() { if (canInput() && desktopPointerMode === "trackpad") trackpad.rightClick(); };
  window.ambleSetDesktopTrackpadDragging = function(active) { if (canInput() && desktopPointerMode === "trackpad") trackpad.setDragging(active === true); };
  window.ambleDesktopTrackpadContact = function(phase, contact, width, height) {
    if (!canInput() || desktopPointerMode !== "trackpad") { trackpad.release(); return; }
    if (!contact || !Number.isSafeInteger(contact.pointerId) || !Number.isFinite(contact.clientX) || !Number.isFinite(contact.clientY)) return;
    if (phase === "begin") trackpad.begin(contact);
    else if (phase === "move") trackpad.move(contact, width, height);
    else if (phase === "end" || phase === "cancel") trackpad.end(contact, phase === "cancel");
  };
  window.ambleDesktopTrackpadClick = function() {
    if (!canInput() || desktopPointerMode !== "trackpad") return;
    var contact = { pointerId: -2, clientX: 0, clientY: 0 };
    trackpad.begin(contact); trackpad.end(contact);
  };
  window.ambleDesktopTrackpadScroll = function(dx, dy) {
    if (!canInput() || desktopPointerMode !== "trackpad" || !Number.isInteger(dx) || !Number.isInteger(dy)) return;
    sendInput({ kind: "scroll", dx: Math.max(-4, Math.min(4, dx)), dy: Math.max(-4, Math.min(4, dy)) });
  };
  function normalized(event) {
    if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return null;
    var rect = video.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    var width = video.videoWidth || rect.width, height = video.videoHeight || rect.height;
    var scale = video.style.objectFit === "cover" ? Math.max(rect.width / width, rect.height / height) : Math.min(rect.width / width, rect.height / height);
    var imageWidth = width * scale, imageHeight = height * scale;
    var left = rect.left + (rect.width - imageWidth) / 2, top = rect.top + (rect.height - imageHeight) / 2;
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom || event.clientX < left || event.clientX > left + imageWidth || event.clientY < top || event.clientY > top + imageHeight) return null;
    return { x: Math.max(0, Math.min(16384, Math.round((event.clientX - left) / imageWidth * 16384))), y: Math.max(0, Math.min(16384, Math.round((event.clientY - top) / imageHeight * 16384))) };
  }
  function canInput() { return inputActive && document.hidden !== true && !videoZoomGesture; }
  function cancelMove() {
    if (moveFrame !== null) cancelAnimationFrame(moveFrame);
    moveFrame = null;
    pendingMove = null;
  }
  function flushMove() {
    var event = pendingMove;
    cancelMove();
    if (event && canInput()) post({ type: "input", event: event });
  }
  function sendInput(event) { flushMove(); post({ type: "input", event: event }); }
  function eventTime(event) { return typeof event.timeStamp === "number" && Number.isFinite(event.timeStamp) && event.timeStamp > 0 ? event.timeStamp : Date.now(); }
  function isSideButton(event) { return event.pointerType !== "touch" && (event.button === 3 || event.button === 4); }
  function pointerButton(button) { return button === 1 ? "middle" : button === 2 ? "right" : "left"; }
  function pressPointer(point, button) {
    if (pressed) return;
    if (button) activeButton = button;
    pressed = true;
    sendInput({ kind: "pointer", x: point.x, y: point.y, down: true, button: activeButton, space: "normalized" });
  }
  function clearTouch() {
    touchStart = null;
  }
  // A still hold lifts as a right click. A quick second tap nearby repeats the
  // first tap's point, so the host sees a double click.
  function settleTap(touch, event) {
    var previous = lastTap;
    lastTap = null;
    var at = eventTime(event);
    if (at - touch.at >= 500) return "right";
    if (previous && at - previous.at <= 400 && Math.hypot(touch.x - previous.x, touch.y - previous.y) <= 24) {
      touch.point = previous.point;
      return "left";
    }
    lastTap = { x: touch.x, y: touch.y, at: at, point: touch.point };
    return activeButton;
  }
  video.addEventListener("pointerdown", function (event) {
    if (!canInput() || isSideButton(event) || (event.pointerType === "touch" && !event.isPrimary)) return;
    if (desktopPointerMode === "trackpad" && event.pointerType === "touch") { trackpad.begin(event); try { video.setPointerCapture(event.pointerId); } catch (error) {} return; }
    if (pressed || touchStart) return;
    var point = normalized(event);
    if (!point) return;
    lastPoint = point;
    activeButton = pointerButton(event.button);
    try { video.setPointerCapture(event.pointerId); } catch (error) {}
    if (event.pointerType === "touch") {
      clearTouch();
      touchStart = { x: event.clientX, y: event.clientY, point: point, radius: Math.max(18, Math.min(32, Math.max(event.width || 0, event.height || 0) / 2)), at: eventTime(event) };
    } else {
      lastTap = null;
      pressPointer(point);
    }
  });
  function releasePointer(event) {
    if (desktopPointerMode === "trackpad" && event.pointerType === "touch") { trackpad.end(event, event.type !== "pointerup" || !canInput()); try { video.releasePointerCapture(event.pointerId); } catch (error) {} return; }
    if (event.pointerId === -1) trackpad.release();
    if (event.type === "pointerup" && isSideButton(event)) return;
    if (event.type === "pointerup" && event.pointerType !== "touch" && event.button !== undefined && pointerButton(event.button) !== activeButton) return;
    var touch = touchStart;
    var tap = touch && !pressed;
    clearTouch();
    if (touch && !pressed && event.type !== "pointercancel" && event.pointerId !== -1 && canInput()) {
      var tapButton = settleTap(touch, event);
      pressPointer(touch.point, tapButton);
    } else if (touch && !pressed) {
      lastTap = null;
    }
    if (!pressed) { cancelMove(); lastPoint = null; return; }
    var point = tap ? touch.point : normalized(event) || lastPoint;
    pressed = false;
    lastPoint = null;
    try { video.releasePointerCapture(event.pointerId); } catch (error) {}
    if (point) sendInput({ kind: "pointer", x: point.x, y: point.y, down: false, button: activeButton, space: "normalized" });
  }
  video.addEventListener("pointerup", releasePointer);
  video.addEventListener("pointercancel", releasePointer);
  video.addEventListener("lostpointercapture", function () { releasePointer({ pointerId: -1 }); });
  video.addEventListener("contextmenu", function (event) { if (canInput()) event.preventDefault(); });
  video.addEventListener("touchstart", function (event) {
    if (event.touches.length > 1) {
      videoZoomGesture = true;
      lastTap = null;
      releasePointer({ pointerId: -1 });
    }
  });
  function finishTouchGesture(event) { if (event.touches.length === 0) videoZoomGesture = false; }
  video.addEventListener("touchend", finishTouchGesture);
  video.addEventListener("touchcancel", finishTouchGesture);
  video.addEventListener("pointermove", function (event) {
    if (!canInput()) return;
    if (desktopPointerMode === "trackpad" && event.pointerType === "touch") { var rect = video.getBoundingClientRect(); trackpad.move(event, rect.width, rect.height); return; }
    var point = normalized(event);
    if (!point) return;
    if (touchStart && !pressed) {
      if (Math.hypot(event.clientX - touchStart.x, event.clientY - touchStart.y) < touchStart.radius) return;
      lastTap = null;
      pressPointer(touchStart.point);
    }
    if (event.pointerType === "touch" && !pressed) return;
    lastPoint = point;
    pendingMove = { kind: "pointer", x: point.x, y: point.y, space: "normalized" };
    if (moveFrame === null) moveFrame = requestAnimationFrame(flushMove);
  });
  function keyName(event) {
    if (event.key === " ") return "Space";
    if (typeof event.key !== "string" || event.key.length === 0 || event.key.length > 64 || event.key === "Dead" || event.key === "Process" || event.key === "Unidentified") return null;
    return event.key;
  }
  function physicalCode(code) { return typeof code === "string" && code !== "Unidentified" && code.length <= 32 && /^[A-Za-z][A-Za-z0-9]*$/.test(code) ? code : null; }
  document.addEventListener("keydown", function (event) {
    if (!canInput() || event.isComposing) return;
    var key = keyName(event);
    if (key === null) return;
    var code = physicalCode(event.code);
    var identity = code || key;
    var held = pressedKeys.get(identity);
    if (!held) {
      held = { kind: "key", key: key, down: true };
      if (code) held.code = code;
      pressedKeys.set(identity, held);
    }
    event.preventDefault();
    sendInput(held);
  });
  document.addEventListener("keyup", function (event) {
    var code = physicalCode(event.code), key = keyName(event);
    var entries = code ? [[code, pressedKeys.get(code)]] : Array.from(pressedKeys.entries()).filter(function (entry) { return entry[1].key === key; });
    entries.forEach(function (entry) {
      if (!entry[1]) return;
      event.preventDefault();
      pressedKeys.delete(entry[0]);
      sendInput(Object.assign({}, entry[1], { down: false }));
    });
  });
  function releaseAllInput() {
    trackpad.release();
    cancelMove();
    clearTouch();
    lastTap = null;
    releasePointer({ pointerId: -1 });
    pressedKeys.forEach(function (event) { post({ type: "input", event: Object.assign({}, event, { down: false }) }); });
    pressedKeys.clear();
  }
  window.ambleSetDesktopInputActive = function (active) {
    if (active !== true) {
      releaseAllInput();
      videoZoomGesture = false;
      if (typeof pinch !== "undefined") pinch = null;
    }
    inputActive = active === true;
  };
  if (typeof window.addEventListener === "function") {
    window.addEventListener("blur", releaseAllInput);
    window.addEventListener("pagehide", releaseAllInput);
  }
  document.addEventListener("visibilitychange", function () { if (document.hidden === true) releaseAllInput(); });
  ${nativeWheelStepperSource()}
  var wheelStepper = createWheelStepper();
  video.addEventListener("wheel", function (event) {
    if (!canInput()) return;
    // An accumulating delta is still ours: the page must not scroll under it.
    event.preventDefault();
    var steps = wheelStepper(event.deltaX, event.deltaY, event.deltaMode);
    if (steps.dx || steps.dy) sendInput({ kind: "scroll", dx: steps.dx, dy: steps.dy });
  }, { passive: false });`;
