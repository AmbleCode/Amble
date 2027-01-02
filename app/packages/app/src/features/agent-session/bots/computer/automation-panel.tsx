import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type {
  BotComputerBrowserLog,
  BotComputerSignIns,
  BotComputerSignInsRequest,
  BotComputerRequest,
  BotComputerStatus,
  BotComputerTarget as BotsComputerTarget,
} from "@getpaseo/protocol/bot-computer";
import { SettingsCard, SettingsDetailRow } from "@/components/settings";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
import { ScrollView } from "@/components/ui/scroll-view";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { settingsStyles } from "@/styles/settings";
import { styles } from "../styles";
import { botsComputerActionLabel, botsComputerStatusLabel } from "./labels";
import { botsComputerSettingsKeys } from "./computer-pane-keys";
import { BrowserLogSection } from "./browser-log";
import { BrowserSignInsSection } from "./browser-sign-ins";

export interface BotsComputerAutomationPorts {
  supports(serverId: string): boolean;
  request(serverId: string, request: BotComputerRequest): Promise<BotComputerStatus>;
  /** COMPAT(botComputerBrowserLog): absent on hosts without it; the section is hidden. */
  supportsBrowserLog?(serverId: string): boolean;
  browserLog?(serverId: string, target: BotsComputerTarget): Promise<BotComputerBrowserLog>;
  /** COMPAT(botComputerSignIns): absent on hosts without it; the section is hidden. */
  supportsSignIns?(serverId: string): boolean;
  signIns?(serverId: string, request: BotComputerSignInsRequest): Promise<BotComputerSignIns>;
}
function buildRequest(
  target: BotsComputerTarget,
  action: "status" | "grant" | "revoke",
  browserId: string | null,
  status: BotComputerStatus | null,
  hostBrowser: boolean,
): BotComputerRequest | null {
  if (action === "status") return { ...target, action };
  if (!status) return null;
  // COMPAT(botHostBrowser): the host opens and grants its own headless tab; no browserId exists.
  if (action === "grant" && hostBrowser)
    return {
      ...target,
      action: "grant_host_browser",
      expectedRevision: status.grant?.revision ?? 0,
    };
  if (action === "grant")
    return browserId
      ? { ...target, action, browserId, expectedRevision: status.grant?.revision ?? 0 }
      : null;
  return status.grant ? { ...target, action, expectedRevision: status.grant.revision } : null;
}
function feedbackCode(error: unknown) {
  return error instanceof Error && /^BOT_COMPUTER_[A-Z_]+$/.test(error.message)
    ? error.message
    : "BOT_COMPUTER_UNAVAILABLE";
}
/** Explicit automation review; saving a destination never calls grant. */
export function BotsComputerAutomationPanel({
  target,
  browserId,
  hostBrowser = false,
  ports,
}: {
  target: BotsComputerTarget | null;
  browserId: string | null;
  /** True when the saved source is the host's own headless browser (`host-browser`). */
  hostBrowser?: boolean;
  ports: BotsComputerAutomationPorts;
}) {
  const { t } = useTranslation();
  const active = useRetainedPanelActive();
  const identity = JSON.stringify([target, browserId, hostBrowser]);
  const latest = useRef({ identity, active, epoch: 0 });
  if (latest.current.identity !== identity || latest.current.active !== active)
    latest.current = { identity, active, epoch: latest.current.epoch + 1 };
  const epoch = latest.current.epoch;
  const pendingRef = useRef<{ token: symbol; epoch: number } | null>(null);
  const [pending, setPending] = useState<{ identity: string; epoch: number } | null>(null);
  const [result, setResult] = useState<{ identity: string; status: BotComputerStatus } | null>(
    null,
  );
  const [failure, setFailure] = useState<{ identity: string; code: string } | null>(null);
  const status = result?.identity === identity ? result.status : null;
  const run = useCallback(
    async (action: "status" | "grant" | "revoke") => {
      if (
        !active ||
        !target ||
        !ports.supports(target.serverId) ||
        pendingRef.current?.epoch === epoch
      )
        return;
      const request = buildRequest(target, action, browserId, status, hostBrowser);
      if (!request) return;
      const token = Symbol();
      pendingRef.current = { token, epoch };
      setPending({ identity, epoch });
      setFailure(null);
      try {
        const next = await ports.request(target.serverId, request);
        if (latest.current.active && latest.current.epoch === epoch)
          setResult({ identity, status: next });
      } catch (error) {
        if (latest.current.active && latest.current.epoch === epoch)
          setFailure({
            identity,
            code: feedbackCode(error),
          });
      } finally {
        if (pendingRef.current?.token === token) {
          pendingRef.current = null;
          setPending(null);
        }
      }
    },
    [active, target, ports, browserId, hostBrowser, status, identity, epoch],
  );
  const refresh = useCallback(() => {
    void run("status");
  }, [run]);
  const grant = useCallback(() => {
    void run("grant");
  }, [run]);
  const revoke = useCallback(() => {
    void run("revoke");
  }, [run]);
  const disabled = !active || pending?.epoch === epoch;
  const supported = !!target && ports.supports(target.serverId);
  // Reading the status grants nothing, so it happens whenever this is shown.
  const load = useRef(refresh);
  load.current = refresh;
  useEffect(() => {
    if (active && supported) load.current();
  }, [active, supported, epoch]);
  return (
    <View style={styles.section} testID="bot-computer-automation">
      <Text accessibilityRole="header" style={settingsStyles.sectionHeaderTitle}>
        {t("Browser automation")}
      </Text>
      {!target && (
        <Text style={styles.muted}>{t("Choose a saved chat on this computer first.")}</Text>
      )}
      {target && !supported && (
        <Text style={styles.muted}>{t(botsComputerSettingsKeys.grantsUnsupported)}</Text>
      )}
      {supported && (
        <>
          <Text style={styles.muted}>
            {t("This chat, selected tab only. Other permissions stay the same.")}
          </Text>
          {status && (
            <>
              <BrowserPermission
                status={status}
                browserId={browserId}
                hostBrowser={hostBrowser}
                disabled={disabled}
                onGrant={grant}
                onRevoke={revoke}
              />
              <ComputerJournal journal={status.journal} />
              <BrowserLog key={identity} target={target} status={status} ports={ports} />
              <BrowserSignIns
                key={`sites ${identity}`}
                target={target}
                status={status}
                ports={ports}
              />
            </>
          )}
          {failure?.identity === identity && (
            <Text style={styles.error} accessibilityRole="alert">
              {failure.code === "BOT_COMPUTER_HOST_BROWSER_UNAVAILABLE"
                ? t("bots.hostBrowserUnavailable", {
                    defaultValue: "Browser did not start. Check the computer, then retry.",
                  })
                : t("Not updated. Refresh before retrying.")}{" "}
              {failure.code}
            </Text>
          )}
          {failure?.identity === identity && (
            <SettingsCard>
              <SettingsDetailRow
                label={t("Refresh browser permission and activity")}
                disabled={disabled}
                onPress={refresh}
              />
            </SettingsCard>
          )}
        </>
      )}
    </View>
  );
}

function BrowserPermission({
  status,
  browserId,
  hostBrowser,
  disabled,
  onGrant,
  onRevoke,
}: {
  status: BotComputerStatus;
  browserId: string | null;
  hostBrowser: boolean;
  disabled: boolean;
  onGrant(): void;
  onRevoke(): void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <Text style={styles.muted} accessibilityLiveRegion="polite">
        {t(
          status.grant?.enabled
            ? "Browser automation permitted for this conversation"
            : "Browser automation not permitted",
        )}
      </Text>
      {!status.browserToolsEnabled && (
        <Text style={styles.muted}>{t("Browser tools are off.")}</Text>
      )}
      {hostBrowser && (
        <Text style={styles.muted}>
          {t("bots.hostBrowserHint", {
            defaultValue: "Allowing it opens a tab on its computer.",
          })}
        </Text>
      )}
      {!browserId && !hostBrowser && (
        <Text style={styles.muted}>{t("Select a browser tab first.")}</Text>
      )}
      <SettingsCard>
        <SettingsDetailRow
          label={
            hostBrowser
              ? t("bots.hostBrowserAllow", {
                  defaultValue: "Allow automation of this computer’s browser",
                })
              : t("Allow automation of selected tab")
          }
          disabled={disabled || (!browserId && !hostBrowser) || !status.browserToolsEnabled}
          onPress={onGrant}
        />
        {status.grant?.enabled ? (
          <SettingsDetailRow
            label={t("Revoke browser automation")}
            disabled={disabled}
            onPress={onRevoke}
          />
        ) : null}
      </SettingsCard>
    </>
  );
}

function BrowserLog({
  target,
  status,
  ports,
}: {
  target: BotsComputerTarget | null;
  status: BotComputerStatus;
  ports: BotsComputerAutomationPorts;
}) {
  const { t } = useTranslation();
  const load = useCallback(() => ports.browserLog!(target!.serverId, target!), [ports, target]);
  // Only for a permitted tab, on a host that keeps the log.
  if (!target || !status.grant?.enabled) return null;
  if (!ports.browserLog || !ports.supportsBrowserLog?.(target.serverId)) return null;
  return (
    <SettingsCard>
      <SettingsDisclosureRow title={t("botsBrowserLog.title")} testID="bot-computer-browser-log">
        <BrowserLogSection load={load} />
      </SettingsDisclosureRow>
    </SettingsCard>
  );
}

function BrowserSignIns({
  target,
  status,
  ports,
}: {
  target: BotsComputerTarget | null;
  status: BotComputerStatus;
  ports: BotsComputerAutomationPorts;
}) {
  const { t } = useTranslation();
  const request = useCallback(
    (site: string | null) =>
      ports.signIns!(
        target!.serverId,
        site === null
          ? { ...target!, action: "sign_ins" }
          : { ...target!, action: "sign_out", site },
      ),
    [ports, target],
  );
  if (!target || !status.grant?.enabled) return null;
  if (!ports.signIns || !ports.supportsSignIns?.(target.serverId)) return null;
  return (
    <SettingsCard>
      <SettingsDisclosureRow title={t("botsSignIns.title")} testID="bot-computer-sign-ins">
        <BrowserSignInsSection request={request} />
      </SettingsDisclosureRow>
    </SettingsCard>
  );
}

function ComputerJournal({ journal }: { journal: BotComputerStatus["journal"] }) {
  const { t } = useTranslation();
  return (
    <SettingsCard>
      <SettingsDisclosureRow title={t("Computer activity")}>
        <Text style={styles.muted}>
          {t("Last 200. No typed text, pages, addresses or commands.")}
        </Text>
        {!journal.length ? (
          <Text style={styles.muted}>
            {t("No computer actions recorded for this conversation.")}
          </Text>
        ) : (
          <ScrollView
            style={journalStyles.scroll}
            testID="bot-computer-journal"
            nestedScrollEnabled
          >
            <View style={styles.section}>
              {journal.toReversed().map((entry) => (
                <View key={entry.id} style={styles.section}>
                  <Text style={styles.text}>
                    {t(botsComputerActionLabel(entry.action))} ·{" "}
                    {t(botsComputerStatusLabel(entry.status))}
                  </Text>
                  <Text style={styles.muted}>
                    {t(entry.actor === "agent" ? "Specialist" : "You")} ·{" "}
                    {new Date(entry.createdAt).toLocaleString()}
                  </Text>
                </View>
              ))}
            </View>
          </ScrollView>
        )}
      </SettingsDisclosureRow>
    </SettingsCard>
  );
}

// The existing scroll owner remains bounded inside both compact and wide sheets.
const journalStyles = StyleSheet.create({ scroll: { maxHeight: 280, flexGrow: 0, minHeight: 0 } });
