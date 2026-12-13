// Reading a places card: where a place can be opened, and a directions link that needs no key of
// ours. OpenStreetMap's own site does the routing in the person's browser, so no routes, times or
// distances are invented here.
import type { GenerativeTravelMode, PlacesArgs } from "@getpaseo/protocol/bot-generative-results";

export type GenerativePlace = PlacesArgs["places"][number];

/** The OpenStreetMap site, used for opening a place and for directions. Nothing is prefetched. */
const OSM = "https://www.openstreetmap.org";

const ENGINES: Record<GenerativeTravelMode, string> = {
  driving: "fossgis_osrm_car",
  cycling: "fossgis_osrm_bike",
  walking: "fossgis_osrm_foot",
  // OpenStreetMap's site has no transit router; it opens its directions view and the person picks.
  transit: "fossgis_osrm_car",
};

export interface Coordinates {
  lat: number;
  lon: number;
}

export function coordinatesOf(place: { lat?: number; lon?: number }): Coordinates | null {
  return place.lat !== undefined && place.lon !== undefined
    ? { lat: place.lat, lon: place.lon }
    : null;
}

const inRange = ({ lat, lon }: Coordinates) =>
  Number.isFinite(lat) &&
  Number.isFinite(lon) &&
  lat >= -90 &&
  lat <= 90 &&
  lon >= -180 &&
  lon <= 180;

/** The place on OpenStreetMap: its pin, or a search for its name and address. */
export function placePageUrl(place: GenerativePlace): string {
  const at = coordinatesOf(place);
  if (at && inRange(at)) {
    const lat = at.lat.toFixed(6);
    const lon = at.lon.toFixed(6);
    return `${OSM}/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`;
  }
  const query = [place.name, place.address].filter(Boolean).join(", ");
  return `${OSM}/search?query=${encodeURIComponent(query)}`;
}

function where(place: GenerativePlace): string {
  const at = coordinatesOf(place);
  if (at && inRange(at)) return `${at.lat.toFixed(6)},${at.lon.toFixed(6)}`;
  return [place.name, place.address].filter(Boolean).join(", ");
}

/**
 * A directions link for the card's route, or null when the card cannot name both ends. The app
 * never routes, times or measures the journey; following the link is the person's choice.
 */
export function directionsUrl(
  places: readonly GenerativePlace[],
  route: NonNullable<PlacesArgs["route"]>,
): string | null {
  const to = places[route.to];
  if (!to || route.from === undefined) return null;
  const from = places[route.from];
  if (!from) return null;
  const mode = route.mode ?? "driving";
  const engine = ENGINES[mode];
  const pair = `${where(from)};${where(to)}`;
  return `${OSM}/directions?engine=${encodeURIComponent(engine)}&route=${encodeURIComponent(pair)}`;
}
