import type { ViewportSnapshot } from "./viewport-state";

export interface ViewportBridgeConfiguration {
  sourceId: string;
  viewport: ViewportSnapshot;
  width: number;
}

/** Fixed app code, never derived from a document. Root admits only its exact SHA-256. */
export const VIEWPORT_BRIDGE_SCRIPT = String.raw`(function () {
  "use strict";
  var script = document.currentScript;
  var config;
  try { config = JSON.parse(script.previousElementSibling.textContent); } catch (_) { return; }
  if (!config || typeof config.sourceId !== "string" || config.sourceId.length > 128 || !Number.isFinite(config.width) || config.width < 1 || config.width > 10000000) return;
  var sourceId = config.sourceId, width = config.width, revision = 0, disposed = false, restoring = false, actualScale = 1;
  var timer = null, pending = new Map(), listeners = [], state, shell = null;
  var supportsZoom = !!(window.CSS && typeof window.CSS.supports === "function" && window.CSS.supports("zoom", "1"));
  function number(value, low, high) { return typeof value === "number" && Number.isFinite(value) && value >= low && value <= high; }
  function viewport(value) {
    if (!value || !(value.zoom === null || number(value.zoom, .01, 2)) || !number(value.x, 0, 10000000) || !number(value.y, 0, 10000000) || !Array.isArray(value.media) || value.media.length > 64) return null;
    var media = [], seen = new Set();
    for (var i = 0; i < value.media.length; i++) {
      var item = value.media[i];
      if (!item || !Number.isInteger(item.index) || !number(item.index, 0, 63) || seen.has(item.index) || !number(item.time, 0, 31536000) || typeof item.paused !== "boolean" || !number(item.volume, 0, 1) || typeof item.muted !== "boolean" || !number(item.rate, .25, 4)) return null;
      seen.add(item.index);
      media.push({ index: item.index, time: item.time, paused: item.paused, volume: item.volume, muted: item.muted, rate: item.rate });
    }
    return { zoom: value.zoom, x: value.x, y: value.y, media: media };
  }
  state = viewport(config.viewport);
  if (!state) return;
  var native = window.ReactNativeWebView;
  function post(type) {
    var message = { type: type, sourceId: sourceId, revision: revision, scale: scale(), viewport: capture() };
    if (native && typeof native.postMessage === "function") native.postMessage(JSON.stringify(message));
    else window.parent.postMessage(message, "*");
  }
  function scale() { return actualScale; }
  function wantedScale() { return state.zoom === null ? Math.max(.01, Math.min(1, (innerWidth || width) / width)) : state.zoom; }
  function players() { return Array.prototype.slice.call(document.querySelectorAll("audio,video"), 0, 64); }
  function coordinate(actual, wanted) {
    // Preserve requested authored coordinates within the browser's physical-pixel rounding.
    var density = number(window.devicePixelRatio, .1, 16) ? window.devicePixelRatio : 1;
    if (Math.abs(actual - wanted * actualScale) <= 1 / density) return wanted;
    return Math.max(0, Math.min(10000000, actual / actualScale));
  }
  function capture() {
    if (innerWidth > 0 && innerHeight > 0 && !restoring) {
      state.x = coordinate(scrollX, state.x);
      state.y = coordinate(scrollY, state.y);
      state.media = players().map(function (element, index) {
        var saved = pending.get(index);
        return saved || { index: index, time: Math.max(0, Math.min(31536000, element.currentTime || 0)), paused: element.paused, volume: element.volume, muted: element.muted, rate: Math.max(.25, Math.min(4, element.playbackRate)) };
      });
    }
    return state;
  }
  function listen(target, event, handler) { target.addEventListener(event, handler); listeners.push(function () { target.removeEventListener(event, handler); }); }
  function changed() {
    if (disposed || restoring) return;
    capture();
    if (timer !== null) return;
    timer = setTimeout(function () { timer = null; if (!disposed) post("viewport.state"); }, 80);
  }
  function applyMedia(element, item) {
    if (disposed) return;
    try {
      element.currentTime = item.time;
      element.volume = item.volume;
      element.muted = item.muted;
      element.playbackRate = item.rate;
      pending.delete(item.index);
      if (item.paused) element.pause();
      else { var play = element.play(); if (play && typeof play.catch === "function") play.catch(changed); }
    } catch (_) { pending.set(item.index, item); }
  }
  function geometry() {
    var surface = document.querySelector("main.layout");
    if (!surface) return;
    if (supportsZoom) { surface.style.zoom = String(actualScale); return; }
    surface.style.zoom = "1";
    surface.style.transformOrigin = "0 0";
    surface.style.position = "absolute";
    surface.style.left = "0";
    surface.style.top = "0";
    if (!shell) {
      shell = document.createElement("div");
      shell.setAttribute("data-viewport-shell", "true");
      shell.style.position = "relative";
      shell.style.overflow = "hidden";
      surface.parentNode.insertBefore(shell, surface);
      shell.appendChild(surface);
    }
    var authoredWidth = Math.max(width, surface.scrollWidth || surface.offsetWidth || width);
    var authoredHeight = Math.max(1, surface.scrollHeight || surface.offsetHeight || 1);
    shell.style.width = String(Math.ceil(Math.min(10000000, authoredWidth) * actualScale)) + "px";
    shell.style.height = String(Math.ceil(Math.min(10000000, authoredHeight) * actualScale)) + "px";
    surface.style.transform = "scale(" + String(actualScale) + ")";
  }
  function apply(value) {
    state = value;
    restoring = true;
    actualScale = wantedScale();
    geometry();
    pending.clear();
    var media = players();
    for (var i = 0; i < value.media.length; i++) {
      var item = value.media[i], element = media[item.index];
      if (!element) continue;
      if (element.readyState > 0) applyMedia(element, item); else pending.set(item.index, item);
    }
    scrollTo(value.x * actualScale, value.y * actualScale);
    restoring = false;
    post("viewport.ready");
  }
  function release() {
    if (disposed) return;
    capture();
    post("viewport.released");
    disposed = true;
    if (timer !== null) clearTimeout(timer);
    listeners.forEach(function (remove) { remove(); });
    pending.clear();
    var media = document.querySelectorAll("audio,video");
    for (var i = 0; i < media.length; i++) {
      media[i].pause();
      media[i].removeAttribute("src");
      var sources = media[i].querySelectorAll("source");
      for (var j = 0; j < sources.length; j++) sources[j].removeAttribute("src");
      media[i].load();
    }
  }
  function command(event) {
    if (disposed || (!(native && typeof native.postMessage === "function") && event.source !== window.parent)) return;
    var value = event.data;
    if (typeof value === "string") { if (value.length > 65536) return; try { value = JSON.parse(value); } catch (_) { return; } }
    if (!value || value.sourceId !== sourceId || !Number.isInteger(value.revision) || !number(value.revision, revision, 1000000000)) return;
    if (value.type === "viewport.dispose") { revision = value.revision; release(); return; }
    if (value.type !== "viewport.configure") return;
    var next = viewport(value.viewport);
    if (!next) return;
    if (next.zoom !== state.zoom) { var latest = capture(); next.x = latest.x; next.y = latest.y; next.media = latest.media; }
    revision = value.revision;
    apply(next);
  }
  listen(window, "message", command);
  if (native && typeof native.postMessage === "function") listen(document, "message", command);
  listen(window, "scroll", changed);
  listen(window, "resize", function () { if (innerWidth > 0 && !disposed) apply(capture()); });
  listen(window, "pagehide", release);
  if (typeof window.ResizeObserver === "function") {
    var observer = new ResizeObserver(function () { if (!disposed && !restoring) geometry(); });
    var observed = document.querySelector("main.layout");
    if (observed) observer.observe(observed);
    listeners.push(function () { observer.disconnect(); });
  }
  var media = players();
  media.forEach(function (element, index) {
    ["timeupdate", "pause", "play", "volumechange", "ratechange"].forEach(function (event) { listen(element, event, changed); });
    listen(element, "loadedmetadata", function () { var item = pending.get(index); if (item) applyMedia(element, item); changed(); });
  });
  apply(state);
})();`;

/** Root's native runtime calls this after adding its sanitized document body. No eval/injection API. */
export function installViewportBridge(configuration: ViewportBridgeConfiguration): void {
  const config = document.createElement("script");
  config.type = "application/json";
  config.textContent = JSON.stringify(configuration);
  const script = document.createElement("script");
  script.textContent = VIEWPORT_BRIDGE_SCRIPT;
  document.body.append(config, script);
}

/** Root computes/verifies this fixed script's SHA-256 for CSP; never hash document code. */
export const VIEWPORT_BRIDGE_HASH_ALGORITHM = "sha256";
