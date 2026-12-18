import { expect, test } from "vitest";
import { buildPlacesMapDocument, PLACES_MAP_CREDIT } from "./map-document";

const two = [
  { name: "Café Central", lat: 48.2104, lon: 16.3656 },
  { name: "Albertina", lat: 48.2047, lon: 16.3683 },
];

test("the map page draws only the tile hosts and carries OpenTopoMap's credit", () => {
  const document = buildPlacesMapDocument({ places: two });
  expect(document).toContain(PLACES_MAP_CREDIT);
  expect(document).toContain('["a","b","c"]');
  expect(document).toContain(".tile.opentopomap.org");
  expect(document).toContain('"lat":48.2104');
  expect(document).toContain('role="region"');
  expect(document).not.toContain("fetch(");
});

test("a place name cannot close the page's script or inject markup", () => {
  const document = buildPlacesMapDocument({
    places: [{ name: '</script><img src=x onerror="alert(1)">', lat: 1, lon: 2 }],
  });
  const script = document.slice(
    document.indexOf("<script>") + 8,
    document.lastIndexOf("</script>"),
  );
  expect(script).not.toContain("</script>");
  expect(document).toContain("&lt;/script&gt;");
  expect(document).not.toContain("<img src=x");
});

test("a route with a start is sent to the page; a route without one draws no line", () => {
  const withStart = buildPlacesMapDocument({ places: two, route: { from: 0, to: 1 } });
  expect(withStart).toContain('"route":{"from":0,"to":1}');
  const fromHere = buildPlacesMapDocument({ places: two, route: { to: 1 } });
  expect(fromHere).toContain('"route":{"from":null,"to":1}');
  expect(fromHere).toContain("pair.from !== null");
});

test("a place without finite coordinates keeps its position but gets no pin", () => {
  const document = buildPlacesMapDocument({
    places: [{ name: "Nowhere", lat: Number.NaN, lon: 2 }],
  });
  expect(document).toContain('"lat":null');
  expect(document).toContain('"name":"Nowhere"');
  expect(document).toContain("function pinned(point)");
});
