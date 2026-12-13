// The icon names shared Bots screens import, each drawn by its Lucide counterpart at the app's
// stroke (`bots/DESIGN.md` §3 Icons). Company marks are never drawn: a brand name maps to a plain
// glyph for what it stands for.
import {
  Archive,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUp,
  Bell,
  Book,
  Bot,
  Brain,
  Bug,
  Building,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Circle,
  CircleAlert,
  CircleCheck,
  Clock,
  Copy,
  Cpu,
  Ellipsis,
  EllipsisVertical,
  Eye,
  EyeOff,
  File,
  FilePlus,
  FileText,
  Folder,
  Globe,
  History,
  Image,
  Info,
  Key,
  LayoutGrid,
  Link,
  ListTree,
  Lock,
  LogOut,
  Mail,
  MessageSquare,
  MessageSquareText,
  MessagesSquare,
  Mic,
  Monitor,
  Pause,
  Pencil,
  Pin,
  Plug,
  Plus,
  RefreshCw,
  Route,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Square,
  SquarePen,
  Terminal,
  Trash2,
  TriangleAlert,
  Unplug,
  UsersRound,
  Wrench,
  X,
} from "lucide-react-native";
import type { KitIcon } from "../components/icon";

/** An icon a shared screen passes around: any glyph the kit's `Icon` can draw. */
export type TablerIcon = KitIcon;

export const IconAlertCircle: KitIcon = CircleAlert;
export const IconAlertTriangle: KitIcon = TriangleAlert;
export const IconArchive: KitIcon = Archive;
export const IconArrowLeft: KitIcon = ArrowLeft;
export const IconArrowUp: KitIcon = ArrowUp;
export const IconArrowsExchange: KitIcon = ArrowLeftRight;
export const IconBell: KitIcon = Bell;
export const IconBook: KitIcon = Book;
export const IconBrain: KitIcon = Brain;
export const IconBrandGoogle: KitIcon = Globe;
export const IconBrandSlack: KitIcon = MessageSquare;
export const IconBrandTeams: KitIcon = UsersRound;
export const IconBrandWindows: KitIcon = Monitor;
export const IconBug: KitIcon = Bug;
export const IconBuilding: KitIcon = Building;
export const IconCheck: KitIcon = Check;
export const IconChecks: KitIcon = CheckCheck;
export const IconChevronDown: KitIcon = ChevronDown;
export const IconChevronLeft: KitIcon = ChevronLeft;
export const IconChevronRight: KitIcon = ChevronRight;
export const IconCircle: KitIcon = Circle;
export const IconCircleCheckFilled: KitIcon = CircleCheck;
export const IconClock: KitIcon = Clock;
export const IconCopy: KitIcon = Copy;
export const IconCpu: KitIcon = Cpu;
export const IconDeviceDesktop: KitIcon = Monitor;
export const IconDeviceMobile: KitIcon = Smartphone;
export const IconDeviceMobileMessage: KitIcon = MessageSquareText;
export const IconDots: KitIcon = Ellipsis;
export const IconDotsVertical: KitIcon = EllipsisVertical;
export const IconEdit: KitIcon = SquarePen;
export const IconEye: KitIcon = Eye;
export const IconEyeOff: KitIcon = EyeOff;
export const IconFile: KitIcon = File;
export const IconFilePlus: KitIcon = FilePlus;
export const IconFileText: KitIcon = FileText;
export const IconFolder: KitIcon = Folder;
export const IconHistory: KitIcon = History;
export const IconInfoCircle: KitIcon = Info;
export const IconKey: KitIcon = Key;
export const IconLayoutGrid: KitIcon = LayoutGrid;
export const IconLink: KitIcon = Link;
export const IconLock: KitIcon = Lock;
export const IconLogout: KitIcon = LogOut;
export const IconMail: KitIcon = Mail;
export const IconMessages: KitIcon = MessagesSquare;
export const IconMicrophone: KitIcon = Mic;
export const IconPencil: KitIcon = Pencil;
export const IconPhoto: KitIcon = Image;
export const IconPin: KitIcon = Pin;
export const IconPlayerPause: KitIcon = Pause;
export const IconPlayerStopFilled: KitIcon = Square;
export const IconPlug: KitIcon = Plug;
export const IconPlugOff: KitIcon = Unplug;
export const IconPlus: KitIcon = Plus;
export const IconRefresh: KitIcon = RefreshCw;
export const IconRobot: KitIcon = Bot;
export const IconRoute: KitIcon = Route;
export const IconSearch: KitIcon = Search;
export const IconSelector: KitIcon = ChevronsUpDown;
export const IconSettings: KitIcon = Settings;
export const IconShieldLock: KitIcon = ShieldCheck;
export const IconSparkles: KitIcon = Sparkles;
export const IconSubtask: KitIcon = ListTree;
export const IconTerminal2: KitIcon = Terminal;
export const IconTool: KitIcon = Wrench;
export const IconTrash: KitIcon = Trash2;
export const IconUsersGroup: KitIcon = UsersRound;
export const IconWorld: KitIcon = Globe;
export const IconX: KitIcon = X;
