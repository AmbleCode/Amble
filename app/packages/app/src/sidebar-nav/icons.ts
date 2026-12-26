import type { LucideIcon } from "lucide-react-native";
import Activity from "lucide-react-native/icons/activity";
import AppWindow from "lucide-react-native/icons/app-window";
import CalendarClock from "lucide-react-native/icons/calendar-clock";
import CircleGauge from "lucide-react-native/icons/circle-gauge";
import Files from "lucide-react-native/icons/files";
import FolderOpen from "lucide-react-native/icons/folder-open";
import History from "lucide-react-native/icons/rotate-ccw-clock";
import Plus from "lucide-react-native/icons/plus";
import Search from "lucide-react-native/icons/search";
import { AmbleBotIcon } from "@/components/icons/amble-bot-icon";
import type { BuiltinSidebarItemId } from "./model";

// Kept apart from the model so code that only needs the saved-row logic (the end-to-end helpers
// run in Node) does not load the icon libraries.

/** Each built-in's icon, wherever the item is drawn or named: the sidebar, More, and Settings. */
const BUILTIN_ICONS: Record<BuiltinSidebarItemId, LucideIcon> = {
  "new-workspace": Plus,
  activity: Activity,
  artifacts: Files,
  dots: AmbleBotIcon,
  history: History,
  library: FolderOpen,
  search: Search,
  "shared-apps": AppWindow,
  schedules: CalendarClock,
  usage: CircleGauge,
};

export function builtinSidebarNavIcon(id: BuiltinSidebarItemId): LucideIcon {
  return BUILTIN_ICONS[id];
}
