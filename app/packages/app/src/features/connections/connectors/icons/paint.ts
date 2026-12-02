import { CONNECTOR_APP_ART, CONNECTOR_ART, type ConnectorArt } from "./art.gen";

export interface ConnectorArtImageProps {
  art: ConnectorArt;
  size: number;
  /** The text colour, used by single-colour artwork that records no brand colour. */
  color?: string;
}

/** The bundled logo for a catalogue app, or null when the app shows its initial. */
export function connectorArt(appId: string): ConnectorArt | null {
  if (!Object.hasOwn(CONNECTOR_APP_ART, appId)) return null;
  const key = CONNECTOR_APP_ART[appId];
  return (key ? CONNECTOR_ART[key] : null) ?? null;
}

/** The artwork as drawn: its own colours, or the one colour single-colour artwork inherits. */
export function paintedSvg(art: ConnectorArt, foreground: string): string {
  if (art.paint === "own") return art.svg;
  const colour = art.color ?? foreground;
  if (art.svg.includes("currentColor")) return art.svg.replaceAll("currentColor", colour);
  // Artwork with no fill anywhere would otherwise draw black on a dark tile.
  return art.svg.replace("<svg", `<svg fill="${colour}"`);
}
