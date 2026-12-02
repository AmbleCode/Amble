import { useMemo } from "react";
import { Image } from "react-native";
import { paintedSvg, type ConnectorArtImageProps } from "./paint";

/**
 * Web draws each logo as its own image, so the ids inside one file cannot reach another's and
 * the file renders as its author drew it.
 */
export function ConnectorArtImage({ art, size, color = "#6b7280" }: ConnectorArtImageProps) {
  const source = useMemo(
    () => ({
      uri: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(paintedSvg(art, color))}`,
    }),
    [art, color],
  );
  const style = useMemo(() => ({ width: size, height: size }), [size]);
  return <Image source={source} style={style} resizeMode="contain" />;
}
