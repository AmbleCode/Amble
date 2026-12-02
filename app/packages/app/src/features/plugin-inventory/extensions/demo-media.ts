import type { ImageSourcePropType } from "react-native";
import lyre_design from "./assets/demos/amble-design/panel.png";
import lyre_context from "./assets/demos/amble-context/panel.png";
import lyre_teams from "./assets/demos/amble-teams/panel.png";
import video_editor from "./assets/demos/video-editor/panel.png";

import terminalAppearance from "./assets/demos/terminal-appearance/panel.png";

const DEMO_IMAGES: Record<string, ImageSourcePropType> = {
  "amble-design/panel.png": lyre_design,
  "amble-context/panel.png": lyre_context,
  "amble-teams/panel.png": lyre_teams,
  "video-editor/panel.png": video_editor,
  "terminal-appearance/panel.png": terminalAppearance,
};

export function resolveDemoImage(path: string): ImageSourcePropType | null {
  return Object.hasOwn(DEMO_IMAGES, path) ? DEMO_IMAGES[path] : null;
}
