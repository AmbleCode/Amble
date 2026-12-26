import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import type { SharedBotSpecialist } from "@getpaseo/protocol/bot-specialists";
import { styles } from "../styles";
import { botsSharingError, type BotsSharingHost, type BotsSharingPorts } from "./model";

interface HostRecords {
  records: readonly SharedBotSpecialist[];
  notice: string;
}

function SharedDefinitionRow({
  host,
  record,
  busy,
  ambiguous,
  add,
}: {
  host: BotsSharingHost;
  record: SharedBotSpecialist;
  busy: boolean;
  ambiguous: boolean;
  add(host: BotsSharingHost, record: SharedBotSpecialist): Promise<void>;
}) {
  const { t } = useTranslation();
  const onPress = useCallback(() => {
    void add(host, record);
  }, [add, host, record]);
  return (
    <View style={styles.navSharedRow}>
      <Button
        size="sm"
        variant="ghost"
        style={styles.navSharedAction}
        textStyle={styles.navText}
        disabled={busy}
        onPress={onPress}
        accessibilityLabel={
          ambiguous
            ? t("Add shared specialist: {{name}} from {{computer}}", {
                name: record.name,
                computer: host.label,
              })
            : t("Add shared specialist: {{name}}", { name: record.name })
        }
      >
        {record.name}
      </Button>
    </View>
  );
}

export function BotsSharedSpecialists({
  hosts,
  active,
  ports,
  title,
}: {
  hosts: readonly BotsSharingHost[];
  active: boolean;
  ports: BotsSharingPorts;
  title?: string;
}) {
  const { t } = useTranslation();
  const supported = useMemo(() => hosts.filter((host) => host.supported !== false), [hosts]);
  const [loads, setLoads] = useState<Readonly<Record<string, HostRecords>>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const translate = useRef(t);
  translate.current = t;
  const generation = useRef(0);
  const invalidate = useCallback(() => {
    generation.current++;
  }, []);
  const visible = useRef(active);
  visible.current = active;
  const refresh = useCallback(async () => {
    if (!visible.current || !supported.length) return;
    const token = ++generation.current;
    setBusy(true);
    setNotice("");
    setLoads({});
    const results = await Promise.all(
      supported.map(async (host): Promise<[string, HostRecords]> => {
        if (!host.available)
          return [
            host.serverId,
            {
              records: [],
              notice: translate.current(
                "{{computer}} shared specialists unavailable. Connect this computer with sharing support and current access.",
                { computer: host.label },
              ),
            },
          ];
        try {
          const result = await ports.request(host.serverId, { action: "list" });
          return [
            host.serverId,
            { records: result.records.filter((row) => row.shared), notice: "" },
          ];
        } catch (error) {
          return [
            host.serverId,
            { records: [], notice: translate.current(botsSharingError(error)) },
          ];
        }
      }),
    );
    if (!visible.current || token !== generation.current) return;
    setLoads(Object.fromEntries(results));
    setBusy(false);
  }, [ports, supported]);
  useEffect(() => {
    if (active) void refresh();
    return invalidate;
  }, [active, refresh, invalidate]);
  const add = useCallback(
    async (host: BotsSharingHost, record: SharedBotSpecialist) => {
      if (!visible.current || busy) return;
      const token = ++generation.current;
      setBusy(true);
      try {
        if (
          !(await ports.confirm({
            title: translate.current("Add shared specialist to this device?"),
            message: translate.current(
              "Adds its name and instructions as a private device copy. Chats, models, Spaces and tool permissions are separate. The copy remains if sharing stops.",
            ),
            confirmLabel: translate.current("Add to this device"),
            destructive: false,
          }))
        )
          return;
        if (!visible.current || token !== generation.current) return;
        // A confirmation or background refresh is not continuing source authorization.
        const latest = await ports.request(host.serverId, { action: "read", id: record.id });
        const source = latest.records.find(
          (row) => row.id === record.id && row.shared && row.revision === record.revision,
        );
        if (!visible.current || token !== generation.current) return;
        if (!source) throw new Error("BOT_SPECIALISTS_DENIED");
        await ports.add(source);
        if (visible.current && token === generation.current)
          setNotice(
            translate.current(
              "Added a private copy. Review its model and permissions before sending.",
            ),
          );
      } catch (error) {
        if (visible.current && token === generation.current)
          setNotice(translate.current(botsSharingError(error)));
      } finally {
        if (visible.current && token === generation.current) setBusy(false);
      }
    },
    [busy, ports],
  );
  const rows = useMemo(
    () =>
      supported.flatMap((host) =>
        (loads[host.serverId]?.records ?? []).map((record) => ({ host, record })),
      ),
    [loads, supported],
  );
  const hostNotices = supported.flatMap((host) => {
    const hostNotice = loads[host.serverId]?.notice;
    return hostNotice ? [{ serverId: host.serverId, notice: hostNotice }] : [];
  });
  const empty =
    supported.length > 0 &&
    supported.every((host) => loads[host.serverId] !== undefined) &&
    !rows.length &&
    !hostNotices.length;
  if (!supported.length) return null;
  return (
    <View style={styles.navSection}>
      <View style={styles.navHeadingRow}>
        {title ? <Text style={styles.navHeading}>{t(title)}</Text> : <View />}
        <Button
          size="sm"
          variant="ghost"
          style={styles.navIconControl}
          leftIcon={RefreshCw}
          disabled={!active || busy}
          onPress={refresh}
          accessibilityLabel={busy ? t("Loading…") : t("Refresh shared specialists")}
        />
      </View>
      {rows.map(({ host, record }) => (
        <SharedDefinitionRow
          key={`${host.serverId}:${record.id}`}
          host={host}
          record={record}
          busy={busy}
          ambiguous={rows.some((row) => row.host !== host && row.record.name === record.name)}
          add={add}
        />
      ))}
      {hostNotices.map(({ serverId, notice: hostNotice }) => (
        <Text key={serverId} accessibilityLiveRegion="polite" style={styles.muted}>
          {hostNotice}
        </Text>
      ))}
      {empty && (
        <Text accessibilityLiveRegion="polite" style={styles.muted}>
          {t("Nothing shared yet.")}
        </Text>
      )}
      {!!notice && (
        <Text accessibilityLiveRegion="polite" style={styles.muted}>
          {notice}
        </Text>
      )}
    </View>
  );
}
