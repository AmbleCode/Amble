import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { getElectronHost } from "@/desktop/electron/host";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";

export interface ComputerUseBot {
  agentId: string;
  name: string | null;
  enabled: boolean;
}

type ComputerUseBotsRequest = (
  input: { listBots: true } | { agentId: string; botEnabled: boolean },
) => Promise<{ supported: boolean; bots: ComputerUseBot[] }>;

type Failure = "load" | "save" | null;

/**
 * The local Owner's switch per Bot for this Windows computer (ADR-0398). Only Bots the desktop
 * refuses without it are listed.
 */
export function OwnerComputerUseBots({
  state,
  request,
}: {
  state: { supported: boolean; enabled: boolean } | null;
  /**
   * The computer-use owner bridge call. The desktop forwards the Bot requests over it; an older
   * desktop refuses them, which the list reports.
   */
  request: unknown;
}) {
  const platform = getElectronHost()?.platform;
  if (!state?.supported || (platform !== "win32" && platform !== "windows")) return null;
  return (
    <ComputerUseBots request={request as ComputerUseBotsRequest} computerEnabled={state.enabled} />
  );
}

function ComputerUseBots({
  request,
  computerEnabled,
}: {
  request: ComputerUseBotsRequest;
  computerEnabled: boolean;
}) {
  const { t } = useTranslation();
  const [bots, setBots] = useState<ComputerUseBot[] | null>(null);
  const [failure, setFailure] = useState<Failure>(null);
  const [pending, setPending] = useState(true);
  const generation = useRef(0);
  const inFlight = useRef(true);

  const send = useCallback(
    async (input: Parameters<ComputerUseBotsRequest>[0]) => {
      const current = ++generation.current;
      inFlight.current = true;
      setPending(true);
      setFailure(null);
      try {
        const next = await request(input);
        if (!Array.isArray(next?.bots)) throw new Error("COMPUTER_USE_BOT_LIST_FAILED");
        if (generation.current === current) setBots(next.bots);
      } catch {
        if (generation.current === current) setFailure("listBots" in input ? "load" : "save");
      } finally {
        if (generation.current === current) {
          inFlight.current = false;
          setPending(false);
        }
      }
    },
    [request],
  );
  const load = useCallback(() => void send({ listBots: true }), [send]);

  useEffect(() => {
    load();
    return () => {
      generation.current += 1;
    };
  }, [load]);

  const toggle = useCallback(
    (agentId: string, name: string, enabled: boolean) => {
      if (inFlight.current) return;
      if (!enabled) {
        void send({ agentId, botEnabled: false });
        return;
      }
      void confirmDialog({
        title: t("computerUseBots.confirmTitle", { name }),
        message: t("computerUseBots.confirmMessage"),
        confirmLabel: t("computerUseBots.confirmAction"),
        cancelLabel: t("common.actions.cancel"),
        destructive: true,
      }).then((confirmed) => {
        if (confirmed && !inFlight.current) void send({ agentId, botEnabled: true });
        return undefined;
      });
    },
    [send, t],
  );

  return (
    <View testID="computer-use-bots">
      <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
        <View style={settingsStyles.rowContent}>
          <Text style={settingsStyles.rowTitle}>{t("computerUseBots.title")}</Text>
          <Text style={settingsStyles.rowHint}>{t("computerUseBots.hint")}</Text>
          {!computerEnabled ? (
            <Text style={settingsStyles.rowHint}>{t("computerUseBots.computerOff")}</Text>
          ) : null}
          {bots === null && !failure ? (
            <Text style={settingsStyles.rowHint}>{t("computerUseBots.loading")}</Text>
          ) : null}
          {bots?.length === 0 ? (
            <Text style={settingsStyles.rowHint}>{t("computerUseBots.empty")}</Text>
          ) : null}
          {failure ? (
            <Text style={settingsStyles.rowError} accessibilityRole="alert">
              {t(failure === "load" ? "computerUseBots.failed" : "computerUseBots.saveFailed")}
            </Text>
          ) : null}
        </View>
        {failure === "load" ? (
          <Button
            variant="outline"
            size="sm"
            onPress={load}
            disabled={pending}
            accessibilityLabel={t("computerUseBots.retry")}
            testID="computer-use-bots-retry"
          >
            {t("computerUseBots.retry")}
          </Button>
        ) : null}
      </View>
      {bots?.map((bot) => (
        <BotRow key={bot.agentId} bot={bot} disabled={pending} onToggle={toggle} />
      ))}
    </View>
  );
}

function BotRow({
  bot,
  disabled,
  onToggle,
}: {
  bot: ComputerUseBot;
  disabled: boolean;
  onToggle: (agentId: string, name: string, enabled: boolean) => void;
}) {
  const { t } = useTranslation();
  const name = bot.name?.trim() || t("computerUseBots.unnamed", { id: bot.agentId.slice(0, 8) });
  const change = useCallback(
    (enabled: boolean) => onToggle(bot.agentId, name, enabled),
    [bot.agentId, name, onToggle],
  );
  return (
    <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{name}</Text>
      </View>
      <Switch
        value={bot.enabled}
        onValueChange={change}
        disabled={disabled}
        accessibilityLabel={name}
        testID={`computer-use-bot-${bot.agentId}`}
      />
    </View>
  );
}
