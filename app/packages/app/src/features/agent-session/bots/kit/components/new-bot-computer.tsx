// New Bot's computer choice, on Amble's own host picker. With one computer there is nothing to
// pick, so it is named; with none saved yet, nothing is shown.
import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import { HostPicker } from "@/components/hosts/host-picker";
import { PressHighlight } from "@/components/ui/press-highlight";
import { SelectFieldTrigger } from "@/components/ui/select-field";
import { hostDisplayName } from "@/hosts/host-display-name";
import { useHostRuntimeConnectionStatuses, useHosts } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import {
  chooseNewBotComputer,
  COMPUTER_PROBLEMS,
  newBotComputerStanding,
} from "../../new-bot-computer";
import { currentSeamHost } from "../../seams/host";
import { Description } from "../compat/heroui/description";
import { Label } from "../compat/heroui/label";
import { TextField } from "../compat/heroui/text-field";
import { useBotsStrings } from "../strings";
import { Text } from "./text";

export interface NewBotComputer {
  /** The computer the new Bot goes on; undefined when this device has none saved. */
  serverId: string | undefined;
  /** True while the shown computer cannot take a Bot. */
  blocked: boolean;
  field: ReactNode;
}

export function useNewBotComputer(): NewBotComputer {
  const { t } = useBotsStrings();
  const hosts = useHosts();
  const hostIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const connections = useHostRuntimeConnectionStatuses(hostIds);
  const sessions = useSessionStore((state) => state.sessions);
  const [picked, setPicked] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<View>(null);
  const openPicker = useCallback(() => setOpen(true), []);

  const computers = useMemo(
    () =>
      hosts.map((host) => {
        const info = sessions[host.serverId]?.serverInfo;
        const standing = newBotComputerStanding({
          connection: connections.get(host.serverId),
          permissions: info?.permissions,
          botSync: info?.features?.botSync,
        });
        return { serverId: host.serverId, label: hostDisplayName(host), standing };
      }),
    [connections, hosts, sessions],
  );
  const options = useMemo(
    () =>
      computers.map(({ serverId, label, standing }) => ({
        serverId,
        label,
        ...(standing === "ready" ? {} : { unavailableReason: t(COMPUTER_PROBLEMS[standing]) }),
      })),
    [computers, t],
  );
  const chosen = chooseNewBotComputer(computers, picked, currentSeamHost()?.serverId ?? null);
  const shown = options.find((option) => option.serverId === chosen?.serverId);
  const problem = shown?.unavailableReason;
  const display = useMemo(() => (shown ? { label: shown.label } : null), [shown]);

  const field = shown ? (
    <TextField>
      <Label>Computer</Label>
      {options.length === 1 ? (
        <Text testID="bots-new-bot-computer-only">{shown.label}</Text>
      ) : (
        <HostPicker
          hosts={options}
          value={shown.serverId}
          onSelect={setPicked}
          open={open}
          onOpenChange={setOpen}
          anchorRef={anchorRef}
          title={t("Computer")}
        >
          <View ref={anchorRef} collapsable={false}>
            <PressHighlight
              onPress={openPicker}
              accessibilityRole="button"
              accessibilityLabel={`${t("Computer")}: ${shown.label}`}
              testID="bots-new-bot-computer"
            >
              <SelectFieldTrigger display={display} placeholder={t("Computer")} />
            </PressHighlight>
          </View>
        </HostPicker>
      )}
      {problem ? (
        <Description className="text-danger">{problem}</Description>
      ) : (
        <Description>{"The Bot's chats, files and schedules stay on this computer."}</Description>
      )}
    </TextField>
  ) : null;

  return { serverId: shown?.serverId, blocked: Boolean(problem), field };
}
