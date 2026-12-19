import { Image } from "react-native";
import type { SvgPictureViewProps } from "./types";

// Platform files replace this one. It exists for type resolution and unit tests.
export function SvgPictureView({ picture, label, onError }: SvgPictureViewProps) {
  return <Image source={picture} accessibilityLabel={label} onError={onError} />;
}
