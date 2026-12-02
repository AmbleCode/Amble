import {
  ALargeSmall,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Ellipsis,
  Info,
  List,
  Search,
  X,
} from "lucide-react-native";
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
