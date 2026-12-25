import ALargeSmall from "lucide-react-native/icons/a-large-small";
import Check from "lucide-react-native/icons/check";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import Copy from "lucide-react-native/icons/copy";
import Download from "lucide-react-native/icons/download";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import Info from "lucide-react-native/icons/info";
import List from "lucide-react-native/icons/list";
import Search from "lucide-react-native/icons/search";
import X from "lucide-react-native/icons/x";
import { withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";

/** Theme-reactive icons; pass `uniProps={iconMuted}` or `iconForeground`. */
export const ReaderIcon = {
  TextSize: withUnistyles(ALargeSmall),
  Check: withUnistyles(Check),
  Down: withUnistyles(ChevronDown),
  Up: withUnistyles(ChevronUp),
  Copy: withUnistyles(Copy),
  Download: withUnistyles(Download),
  More: withUnistyles(Ellipsis),
  Info: withUnistyles(Info),
  List: withUnistyles(List),
  Search: withUnistyles(Search),
  Close: withUnistyles(X),
};

export const iconMuted = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
export const iconForeground = (theme: Theme) => ({ color: theme.colors.foreground });
