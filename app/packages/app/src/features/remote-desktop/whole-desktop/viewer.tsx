import { Text } from "react-native";
import { styles } from "./styles";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { DesktopSource } from "./source-chooser";
import type { DesktopWatch } from "@/features/agent-session/agent-desktop-preview";
import type { DesktopAgentReturnTarget } from "./agent-return-target";
export function DesktopViewer(_props: {
  serverId: string;
  title: string;
  onStop(): void;
  onBack?: () => void;
  backLabel?: string;
  switchScopeKey?: string;
  onSessionOpen?: (sessionId: string) => void;
  onSessionEnded?: (code: string) => void;
  viewerClient?: DaemonClient;
  source?: DesktopSource | null;
  panelInstanceId?: string;
  active?: boolean;
  embedded?: boolean;
  hostPlatform?: string | null;
  onScreenChange?: (screenId: string) => void;
  onRouteChange?: (mode: "native" | "legacy", screenId?: string) => void;
  watch?: DesktopWatch;
  returnTarget?: DesktopAgentReturnTarget | null;
}) {
  return (
    <Text style={styles.text}>
      Whole-desktop viewing is available in Amble on a desktop computer.
    </Text>
  );
}
