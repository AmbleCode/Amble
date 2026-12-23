import { Image } from "react-native";
import SquareTerminal from "lucide-react-native/icons/square-terminal";
import { useMemo } from "react";
import { SvgIcon, useProviderIcon } from "@/components/provider-icons";
import { GitHubIcon } from "@/components/icons/github-icon";
import { CLI_ICON_SVGS } from "./marks";
import aiderImage from "./assets/aider.png";

const aiderSource = typeof aiderImage === "string" ? { uri: aiderImage } : aiderImage;

export function CliIcon({
  iconKey,
  size = 14,
  color = "currentColor",
}: {
  iconKey: string | undefined;
  size?: number;
  color?: string;
}) {
  const ProviderIcon = useProviderIcon(iconKey ?? "");
  const imageStyle = useMemo(() => ({ width: size, height: size }), [size]);
  const svg = iconKey ? CLI_ICON_SVGS[iconKey] : undefined;
  if (svg) return <SvgIcon svg={svg} size={size} color={color} />;
  if (iconKey === "github") return <GitHubIcon size={size} color={color} />;
  if (iconKey === "aider") {
    return (
      <Image source={aiderSource} style={imageStyle} resizeMode="contain" accessible={false} />
    );
  }
  if (!iconKey) return <SquareTerminal size={size} color={color} />;
  return <ProviderIcon size={size} color={color} />;
}
