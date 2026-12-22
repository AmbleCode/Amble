import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";
import {
  requestBotAccess,
  requestBotsComputerPolicy,
  requestBotsConnections,
} from "../host-capabilities";
import type { DotsData } from "../model";
import { approvalsChats } from "./chats";
import { KindDefaults, useAskKinds } from "./kind-defaults";
import {
  loadAllowed,
  pausedBy,
  revokeAllowed,
  type AllowedItem,
  type AllowedList,
  type ApprovalsPorts,
} from "./model";

const code = (error: unknown) =>
  error instanceof Error && /^BOT_[A-Z_]+$/.test(error.message)
    ? error.message
    : "BOT_CONNECTIONS_UNAVAILABLE";

function AllowedRow({
  item,
  bot,
  busy,
  paused,
  onRevoke,
}: {
  item: AllowedItem;
  bot: string | null;
  busy: boolean;
  paused: boolean;
  onRevoke(item: AllowedItem): void;
}) {
  const { t } = useTranslation();
  const revoke = useCallback(() => onRevoke(item), [item, onRevoke]);
  let label: string;
  let hint: string;
  if (item.type === "mode") {
    label = bot ?? t("botsSettings.approvalsThisComputer");
    hint = t("botsSettings.approvalsAllConnections");
  } else {
    label = item.name;
    let how = t("botsSettings.approvalsRuns");
    if (item.type === "connection-answer" && item.scope === "conversation")
      how = t("botsSettings.approvalsConversation");
    else if (item.type !== "tool") how = t("botsSettings.approvalsAlways");
    if (paused) how = t("botsSettings.approvalsKindAskHint");
    hint = bot ? `${bot} · ${how}` : how;
  }
  const ask = item.type === "tool" || item.type === "mode";
  return (
    <SettingsRow label={label} hint={hint}>
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        testID={`approvals-revoke-${item.key}`}
        onPress={revoke}
      >
        {ask ? t("botsSettings.approvalsAskFirst") : t("botsSettings.approvalsTurnOff")}
      </Button>
    </SettingsRow>
  );
}

/** One place to see and take back what Bots on this computer may do without asking. */
export function BotApprovalsSheet({
  serverId,
  data,
  editable,
  onClose,
}: {
  serverId: string;
  data: DotsData;
  /** False for a viewer who does not administer this computer. The computer checks it too. */
  editable: boolean;
  onClose(): void;
}) {
  const { t } = useTranslation();
  const header = useMemo(() => ({ title: t("botsSettings.approvals") }), [t]);
  const ports = useMemo<ApprovalsPorts>(
    () => ({
      connections: (request) => requestBotsConnections(serverId, request),
      computer: (request) => requestBotsComputerPolicy(serverId, request),
      access: (request) => requestBotAccess(serverId, request),
    }),
    [serverId],
  );
  const chats = useRef(approvalsChats(data, serverId));
  chats.current = approvalsChats(data, serverId);
  const [list, setList] = useState<AllowedList | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  const showError = useCallback((caught: unknown) => setError(code(caught)), []);
  const askKinds = useAskKinds(serverId, showError);
  const load = useCallback(async () => {
    const next = await loadAllowed(chats.current, ports);
    if (alive.current) setList(next);
  }, [ports]);
  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
    };
  }, [load]);
  const revoke = useCallback(
    async (item: AllowedItem) => {
      setBusy(true);
      setError(null);
      try {
        await revokeAllowed(item, ports);
      } catch (caught) {
        if (alive.current) setError(code(caught));
      }
      // Always show what the computer has now, whether or not the change applied.
      await load();
      if (alive.current) setBusy(false);
    },
    [ports, load],
  );
  const onRevoke = useCallback((item: AllowedItem) => void revoke(item), [revoke]);
  const botName = (id: string | null) =>
    id === null ? null : data.dots.find((dot) => dot.id === id)?.name || t("botsSettings.unnamed");
  return (
    <AdaptiveModalSheet visible onClose={onClose} header={header} testID="bot-approvals-sheet">
      <View>
        <SettingsSection title={t("botsSettings.approvalsAllowed")}>
          <SettingsCard>
            {list === null ? <SettingsRow label={t("botsSettings.loading")} /> : null}
            {list?.items.length === 0 && !list.incomplete ? (
              <SettingsRow label={t("botsSettings.approvalsNone")} />
            ) : null}
            {list?.items.map((item) => (
              <AllowedRow
                key={item.key}
                item={item}
                bot={botName(item.botId)}
                busy={busy || !editable}
                paused={pausedBy(item, askKinds.kinds ?? [])}
                onRevoke={onRevoke}
              />
            ))}
          </SettingsCard>
          {list?.incomplete ? (
            <Text style={settingsStyles.rowHint}>{t("botsSettings.approvalsIncomplete")}</Text>
          ) : null}
          {error ? (
            <Text style={settingsStyles.rowHint} accessibilityRole="alert">
              {t("botsSettings.approvalsFailed", { code: error })}
            </Text>
          ) : null}
        </SettingsSection>
        <SettingsSection title={t("botsSettings.approvalsDefaults")}>
          <SettingsCard>
            <KindDefaults state={askKinds} editable={editable} />
          </SettingsCard>
        </SettingsSection>
      </View>
    </AdaptiveModalSheet>
  );
}
