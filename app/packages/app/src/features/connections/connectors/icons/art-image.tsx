import { useMemo } from "react";
import { SvgXml } from "react-native-svg";
import { paintedSvg, type ConnectorArtImageProps } from "./paint";

/** Phones draw the bundled SVG with the app's SVG renderer. */
export function ConnectorArtImage({ art, size, color = "#6b7280" }: ConnectorArtImageProps) {
  const xml = useMemo(() => paintedSvg(art, color), [art, color]);
  return <SvgXml xml={xml} width={size} height={size} />;
}
