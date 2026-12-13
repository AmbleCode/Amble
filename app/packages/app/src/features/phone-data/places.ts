/** A place the person saved, and a rule about arriving at or leaving it. Stored on the phone. */
export interface SavedPlace {
  id: string;
  name: string;
  /** Inside a private place a computer hears only that the person is at a private place. */
  isPrivate: boolean;
  latitude: number;
  longitude: number;
  radius: number;
}

export interface PlaceRule {
  id: string;
  placeId: string;
  event: "arrive" | "leave";
  /** What to do there, in the words the person approved. */
  message: string;
  /** The computer whose chat the reminder opens. */
  serverId: string;
}

export const MAX_PLACES = 20;
export const MIN_RADIUS_M = 100;
export const MAX_RADIUS_M = 500;
export const DEFAULT_RADIUS_M = 150;
export const MAX_RULES = 40;

export function clampRadius(radius: number): number {
  return Math.min(MAX_RADIUS_M, Math.max(MIN_RADIUS_M, radius));
}

export interface Coordinate {
  latitude: number;
  longitude: number;
}

/** Great-circle distance in metres. */
export function distanceMetres(a: Coordinate, b: Coordinate): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(b.latitude - a.latitude);
  const dLon = radians(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The saved places a fix is inside, private ones first so they win. */
export function placesAt(places: readonly SavedPlace[], fix: Coordinate): SavedPlace[] {
  return places
    .filter((place) => distanceMetres(place, fix) <= place.radius)
    .sort((a, b) => Number(b.isPrivate) - Number(a.isPrivate));
}

export interface LocationFix extends Coordinate {
  accuracyMetres: number | null;
  at: string;
}

/** What a computer may hear about a fix. A private place hides where the person is. */
export function describeFix(places: readonly SavedPlace[], fix: LocationFix) {
  const inside = placesAt(places, fix);
  if (inside[0]?.isPrivate) return { place: "at a private place", at: fix.at };
  return {
    ...(inside[0] ? { place: inside[0].name } : {}),
    latitude: fix.latitude,
    longitude: fix.longitude,
    accuracyMetres: fix.accuracyMetres,
    at: fix.at,
  };
}
