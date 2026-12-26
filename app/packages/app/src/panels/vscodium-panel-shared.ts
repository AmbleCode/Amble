import Code2 from "lucide-react-native/icons/code-xml";
import { withUnistyles } from "react-native-unistyles";
import type { PanelPresentation } from "@/panels/panel-registry";

const ThemedCode2 = withUnistyles(Code2);

export const vscodiumPanelPresentation = {
  label: (t) => t("VSCodium IDE"),
  subtitle: (t) => t("Embedded code editor"),
  tooltip: (t) => t("VSCodium IDE"),
  icon: ThemedCode2,
} satisfies PanelPresentation;
