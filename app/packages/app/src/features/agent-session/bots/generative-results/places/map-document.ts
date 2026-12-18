// The opt-in map inside a places card. It is a plain self-contained page for Amble's existing
// sandboxed HTML frame: no library, no fetch, and raster tiles loaded from OpenTopoMap only after
// the person asks to see the map. The choice and what it sends are recorded in the lane report.
import type { Coordinates } from "./model";

/**
 * OpenTopoMap's tile servers, used one subdomain per tile. Their FAQ permits use in an application
 * when the servers are not overloaded, and requires the credit below. The three hosts are also the
 * only origins the frame's policy allows an image from.
 */
export const PLACES_MAP_TILE_ORIGINS = [
  "https://a.tile.opentopomap.org",
  "https://b.tile.opentopomap.org",
  "https://c.tile.opentopomap.org",
] as const;

const TILE_HOSTS = ["a", "b", "c"] as const;

/** Visible wherever a tile is drawn; OpenTopoMap's stated required credit. */
export const PLACES_MAP_CREDIT =
  "Map data © OpenStreetMap contributors, SRTM · Map style © OpenTopoMap (CC BY-SA)";

export interface MapPlace extends Coordinates {
  name: string;
}

export interface PlacesMapInput {
  places: readonly MapPlace[];
  /** Indexes into `places`; `from` is left out when the journey starts where the person is. */
  route?: { from?: number; to: number };
}

interface PageData {
  points: Array<{ lat: number | null; lon: number | null; name: string }>;
  route: { from: number | null; to: number } | null;
}

const PAGE_SCRIPT = String.raw`
(function () {
  var data = __DATA__;
  var map = document.getElementById("map");
  var tiles = document.getElementById("tiles");
  var pins = document.getElementById("pins");
  var line = document.getElementById("route-line");
  var message = document.getElementById("map-error");
  var TILE = 256;
  var MIN_ZOOM = 3;
  var MAX_ZOOM = 16;
  var view = { lat: 0, lon: 0, zoom: 4 };
  var drag = null;

  function project(lat, lon, zoom) {
    var scale = TILE * Math.pow(2, zoom);
    var sin = Math.sin((lat * Math.PI) / 180);
    return [
      ((lon + 180) / 360) * scale,
      (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale
    ];
  }

  function unproject(x, y, zoom) {
    var scale = TILE * Math.pow(2, zoom);
    var n = Math.PI - (2 * Math.PI * y) / scale;
    return {
      lat: (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))),
      lon: (x / scale) * 360 - 180
    };
  }

  function clamp(value, low, high) {
    return Math.min(high, Math.max(low, value));
  }

  function pinned(point) {
    return point && typeof point.lat === "number" && typeof point.lon === "number";
  }

  function fit() {
    var width = map.clientWidth;
    var height = map.clientHeight;
    if (!width || !height) return;
    var usable = data.points.filter(pinned);
    if (!usable.length) return;
    var points = usable.map(function (point) {
      return project(point.lat, point.lon, 0);
    });
    var minX = points[0][0], maxX = points[0][0];
    var minY = points[0][1], maxY = points[0][1];
    for (var index = 1; index < points.length; index += 1) {
      minX = Math.min(minX, points[index][0]);
      maxX = Math.max(maxX, points[index][0]);
      minY = Math.min(minY, points[index][1]);
      maxY = Math.max(maxY, points[index][1]);
    }
    var pad = 52;
    // Spans are in zoom-0 pixels, where a whole city is far under one pixel: guard only against zero.
    var spanX = Math.max(maxX - minX, 1e-9);
    var spanY = Math.max(maxY - minY, 1e-9);
    var scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
    var zoom = scale > 0 ? Math.log(scale) / Math.LN2 : MIN_ZOOM;
    // A lone place keeps a little of its neighbourhood in view.
    view.zoom = clamp(Math.floor(zoom), MIN_ZOOM, usable.length > 1 ? MAX_ZOOM : MAX_ZOOM - 1);
    var center = unproject((minX + maxX) / 2, (minY + maxY) / 2, 0);
    view.lat = center.lat;
    view.lon = center.lon;
  }

  function tileHost(x, y) {
    return __HOSTS__[(((x + y) % 3) + 3) % 3];
  }

  function drawTiles() {
    var width = map.clientWidth;
    var height = map.clientHeight;
    var z = clamp(Math.round(view.zoom), 0, 17);
    var scale = Math.pow(2, view.zoom - z);
    var world = Math.pow(2, z);
    var center = project(view.lat, view.lon, z);
    var left = center[0] - width / (2 * scale);
    var top = center[1] - height / (2 * scale);
    var x0 = Math.floor(left / TILE);
    var x1 = Math.floor((left + width / scale) / TILE);
    var y0 = Math.floor(top / TILE);
    var y1 = Math.floor((top + height / scale) / TILE);
    var fragment = document.createDocumentFragment();
    var total = 0;
    var loaded = 0;
    function settled(ok) {
      return function () {
        if (ok) loaded += 1;
        total -= 1;
        if (total <= 0 && loaded === 0 && data.points.some(pinned)) {
          message.hidden = false;
        }
      };
    }
    tiles.textContent = "";
    message.hidden = true;
    for (var y = y0; y <= y1; y += 1) {
      if (y < 0 || y >= world) continue;
      for (var x = x0; x <= x1; x += 1) {
        var wrapX = ((x % world) + world) % world;
        var image = document.createElement("img");
        image.alt = "";
        image.decoding = "async";
        image.draggable = false;
        image.src =
          "https://" + tileHost(x, y) + ".tile.opentopomap.org/" + z + "/" + wrapX + "/" + y + ".png";
        image.style.left = (x * TILE - left) * scale + "px";
        image.style.top = (y * TILE - top) * scale + "px";
        image.style.width = TILE * scale + 1 + "px";
        image.style.height = TILE * scale + 1 + "px";
        total += 1;
        image.onload = settled(true);
        image.onerror = settled(false);
        fragment.appendChild(image);
      }
    }
    tiles.appendChild(fragment);
    return { left: left, top: top, scale: scale, z: z };
  }

  function drawPins(frame) {
    var fragment = document.createDocumentFragment();
    for (var index = 0; index < data.points.length; index += 1) {
      var point = data.points[index];
      if (!pinned(point)) continue;
      var at = project(point.lat, point.lon, frame.z);
      var pin = document.createElement("div");
      pin.className = "pin";
      pin.style.left = (at[0] - frame.left) * frame.scale + "px";
      pin.style.top = (at[1] - frame.top) * frame.scale + "px";
      pin.title = point.name;
      pin.textContent = String(index + 1);
      fragment.appendChild(pin);
    }
    pins.textContent = "";
    pins.appendChild(fragment);
  }

  function drawRoute(frame) {
    var svg = line.ownerSVGElement;
    svg.setAttribute("viewBox", "0 0 " + map.clientWidth + " " + map.clientHeight);
    var pair = data.route;
    var points = "";
    // Without a start there is no line to draw: the journey begins where the person is, which the
    // app is not told.
    if (pair && pair.from !== null) {
      var indexes = [pair.from, pair.to];
      for (var i = 0; i < indexes.length; i += 1) {
        var point = data.points[indexes[i]];
        if (!pinned(point)) continue;
        var at = project(point.lat, point.lon, frame.z);
        points +=
          (at[0] - frame.left) * frame.scale + "," + (at[1] - frame.top) * frame.scale + " ";
      }
    }
    if (points) {
      line.setAttribute("points", points.trim());
      line.setAttribute("visibility", "visible");
    } else {
      line.setAttribute("visibility", "hidden");
    }
  }

  var fitted = false;
  function tryFit() {
    if (fitted || !map.clientWidth || !map.clientHeight) return;
    fit();
    fitted = true;
  }

  function render() {
    if (!data.points.some(pinned)) return;
    tryFit();
    var frame = drawTiles();
    drawPins(frame);
    drawRoute(frame);
  }

  var renderQueued = false;
  function schedule() {
    if (renderQueued) return;
    renderQueued = true;
    var run = function () {
      renderQueued = false;
      render();
    };
    if (window.requestAnimationFrame) window.requestAnimationFrame(run);
    else setTimeout(run, 16);
  }

  function zoomBy(step) {
    view.zoom = clamp(view.zoom + step, MIN_ZOOM, MAX_ZOOM);
    render();
  }

  map.addEventListener(
    "wheel",
    function (event) {
      event.preventDefault();
      zoomBy(event.deltaY < 0 ? 0.5 : -0.5);
    },
    { passive: false }
  );

  map.addEventListener("pointerdown", function (event) {
    if (event.target.closest && event.target.closest("button")) return;
    drag = { x: event.clientX, y: event.clientY, lat: view.lat, lon: view.lon };
    if (map.setPointerCapture) map.setPointerCapture(event.pointerId);
  });
  map.addEventListener("pointermove", function (event) {
    if (!drag) return;
    var start = project(drag.lat, drag.lon, view.zoom);
    var next = unproject(
      start[0] - (event.clientX - drag.x),
      start[1] - (event.clientY - drag.y),
      view.zoom
    );
    view.lat = clamp(next.lat, -85, 85);
    view.lon = next.lon;
    schedule();
  });
  function endDrag() {
    drag = null;
  }
  map.addEventListener("pointerup", endDrag);
  map.addEventListener("pointercancel", endDrag);

  document.getElementById("zoom-in").addEventListener("click", function () {
    zoomBy(1);
  });
  document.getElementById("zoom-out").addEventListener("click", function () {
    zoomBy(-1);
  });

  render();
  if (typeof ResizeObserver === "function") {
    new ResizeObserver(function () {
      render();
    }).observe(map);
  } else {
    window.addEventListener("resize", render);
  }
})();
`;

const PAGE_STYLE = `
  html, body { margin: 0; height: 100%; background: #e8e6e1; overflow: hidden; }
  body { font: 12px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  #map { position: relative; width: 100%; height: 100%; overflow: hidden; touch-action: none; cursor: grab; }
  #map:active { cursor: grabbing; }
  #tiles, #pins, #route { position: absolute; inset: 0; }
  #tiles img { position: absolute; user-select: none; pointer-events: none; }
  #route { width: 100%; height: 100%; pointer-events: none; }
  #route-line { fill: none; stroke: #b3261e; stroke-width: 3; stroke-dasharray: 7 6; }
  .pin {
    position: absolute; width: 24px; height: 24px; margin: -12px 0 0 -12px; border-radius: 50%;
    background: #b3261e; color: #fff; font-weight: 700; font-size: 11px; line-height: 24px;
    text-align: center; box-shadow: 0 1px 4px rgba(0,0,0,0.35); pointer-events: none;
  }
  #credit {
    position: absolute; right: 4px; bottom: 4px; padding: 2px 6px; border-radius: 4px;
    background: rgba(255,255,255,0.86); color: #333; font-size: 10px; max-width: calc(100% - 8px);
  }
  #zoom { position: absolute; left: 8px; top: 8px; display: flex; flex-direction: column; gap: 4px; }
  #zoom button {
    width: 30px; height: 30px; border: 1px solid #b9b4a9; border-radius: 6px; background: #fff;
    color: #222; font-size: 17px; line-height: 1; cursor: pointer;
  }
  #map-error {
    position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
    padding: 16px; text-align: center; color: #444; background: rgba(232,230,225,0.94);
  }
  #map-error[hidden] { display: none; }
`;

/** JSON safe inside a script element: no `<` can close it, no line separators end it. */
function scriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/**
 * Builds the map page for the sandboxed frame. Only the points given are drawn; the page has no
 * other network access than the three tile hosts.
 */
export function buildPlacesMapDocument(input: PlacesMapInput): string {
  // Every place keeps its position, so the route's indexes and the card's numbers agree even when
  // one place has no coordinates and cannot be pinned.
  const points = input.places.map((place) => ({
    lat: Number.isFinite(place.lat) ? place.lat : null,
    lon: Number.isFinite(place.lon) ? place.lon : null,
    name: place.name,
  }));
  const data: PageData = {
    points,
    route: input.route ? { from: input.route.from ?? null, to: input.route.to } : null,
  };
  const script = PAGE_SCRIPT.replace("__DATA__", scriptJson(data)).replace(
    "__HOSTS__",
    JSON.stringify(TILE_HOSTS),
  );
  const label = points
    .filter((point) => point.lat !== null && point.lon !== null)
    .map((point) => point.name)
    .join(", ");
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>${PAGE_STYLE}</style>
</head>
<body>
<div id="map" role="region" aria-label="${escapeHtml(label)}">
  <div id="tiles"></div>
  <svg id="route"><polyline id="route-line" visibility="hidden"></polyline></svg>
  <div id="pins"></div>
  <div id="zoom"><button id="zoom-in" type="button" aria-label="Zoom in">+</button><button id="zoom-out" type="button" aria-label="Zoom out">−</button></div>
  <div id="credit">${PLACES_MAP_CREDIT}</div>
  <div id="map-error" hidden>Map tiles could not load. Open the map to see it.</div>
</div>
<script>${script}</script>
</body>
</html>`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
