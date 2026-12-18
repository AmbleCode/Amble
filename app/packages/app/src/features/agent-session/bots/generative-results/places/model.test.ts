import { expect, test } from "vitest";
import { parseGenerativeResult } from "@getpaseo/protocol/bot-generative-results";
import { directionsUrl, placePageUrl } from "./model";

const cafe = {
  name: "Café Central",
  address: "Herrengasse 14, Vienna",
  lat: 48.2104,
  lon: 16.3656,
};
const museum = { name: "Albertina", lat: 48.2047, lon: 16.3683 };

test("a place with coordinates opens its pin on OpenStreetMap", () => {
  expect(placePageUrl(cafe)).toBe(
    "https://www.openstreetmap.org/?mlat=48.210400&mlon=16.365600#map=16/48.210400/16.365600",
  );
});

test("a place without coordinates opens a search for its name and address", () => {
  expect(placePageUrl({ name: "Naschmarkt", address: "Vienna" })).toBe(
    "https://www.openstreetmap.org/search?query=Naschmarkt%2C%20Vienna",
  );
});

test("a route between two places asks OpenStreetMap for directions, with no key", () => {
  const url = directionsUrl([cafe, museum], { from: 0, to: 1, mode: "walking" });
  expect(url).toBe(
    "https://www.openstreetmap.org/directions?engine=fossgis_osrm_foot&route=48.210400%2C16.365600%3B48.204700%2C16.368300",
  );
});

test("a route without a given start has no directions link, rather than a guessed one", () => {
  expect(directionsUrl([cafe, museum], { to: 1 })).toBeNull();
});

test("the card accepts places and a route, and refuses a route to a missing place", () => {
  const places = {
    title: "Vienna",
    basis: "read",
    sources: [{ title: "Guide" }],
    places: [cafe, museum],
  };
  expect(parseGenerativeResult("show_places", places)).not.toBeNull();
  expect(parseGenerativeResult("show_places", { ...places, route: { to: 2 } })).toBeNull();
  expect(
    parseGenerativeResult("show_places", {
      ...places,
      places: [{ name: "Half a place", lat: 48.2 }],
    }),
  ).toBeNull();
});

test("a published page is named only by the id it was published under", () => {
  expect(parseGenerativeResult("show_page", { artifactId: "art_01JABCDEF" })).not.toBeNull();
  expect(parseGenerativeResult("show_page", { artifactId: "../secret" })).toBeNull();
});
