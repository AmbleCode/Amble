import { useCallback, useMemo, useState, type ComponentProps, type ComponentType } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { McpServerSummary } from "@getpaseo/protocol/mcp-registry";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import type { McpServerSheet, McpSaveResult } from "@/features/mcp/mcp-servers";
import { botsPresetsResources } from "@/i18n/resources/bots-presets";
import { buildPresetRows, presetAddTarget, type PresetRow } from "./presets-model";
import type { PresetCapabilityId } from "./presets";
import { ConnectionBrandTile } from "./brand-tile";
import { styles } from "./styles";

export type PresetRegistryState =
  | "offline"
  | "olderHost"
  | "denied"
  | "loading"
  | "error"
  | "ready";

export interface PresetRegistry {
  state: PresetRegistryState;
  servers: readonly McpServerSummary[];
  /** The existing registry write. Credentials go through it and never through this section. */
  save(input: McpSaveInput): Promise<McpSaveResult>;
  refresh(): void;
}

/** Supplied by root: the host registry for one computer, resolved from trusted access. */
export interface BotsPresetPorts {
  useRegistry(serverId: string): PresetRegistry;
  computerName(serverId: string): string;
  /** The existing add-server sheet (Tools owner), supplied by root so this panel does not import it. */
  AddSheet: ComponentType<ComponentProps<typeof McpServerSheet>>;
}

type McpSaveInput = Parameters<ComponentProps<typeof McpServerSheet>["onSave"]>[0];
type T = ReturnType<typeof useTranslation>["t"];
const DEFAULTS: Record<string, string> = botsPresetsResources.en;
const tx = (t: T, key: string, values?: Record<string, unknown>) =>
  t(`botsPresets.${key}`, { defaultValue: DEFAULTS[key] ?? key, ...values });

const capabilityList = (t: T, ids: readonly PresetCapabilityId[]) =>
  ids.map((id) => tx(t, `cap_${id}`)).join(", ");

/**
 * Pick an app to pre-fill the existing add-server sheet. Choosing a preset saves nothing,
 * signs nothing in and grants nothing. It never enables a change action: tools the server
 * reports stay off or Ask first in the existing controls.
 */
export function ConnectionPresets({
  serverId,
  presets,
  active,
}: {
  serverId: string;
  presets: BotsPresetPorts;
  active: boolean;
}) {
  const { t } = useTranslation();
  const registry = presets.useRegistry(serverId);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<ReturnType<typeof presetAddTarget>>(null);
  const rows = useMemo(() => buildPresetRows(registry.servers, query), [registry.servers, query]);
  const names = useMemo(() => registry.servers.map((server) => server.name), [registry.servers]);
  const ready = registry.state === "ready";
  const choose = useCallback(
    (row: PresetRow) => {
      if (!active || !ready) return;
      const target = presetAddTarget(row.preset, registry.servers);
      if (target) setOpen((current) => current ?? target);
    },
    [active, ready, registry.servers],
  );
  const close = useCallback(() => setOpen(null), []);
  const save = useCallback(
    (input: McpSaveInput): Promise<McpSaveResult> =>
      active && ready
        ? registry.save(input)
        : Promise.resolve({ ok: false, failure: { code: "UNAVAILABLE" } }),
    [active, ready, registry],
  );
  const refresh = registry.refresh;
  return (
    <View style={styles.section} testID="bots-presets">
      <Text accessibilityRole="header" style={styles.title}>
        {tx(t, "title")}
      </Text>
      <Text style={styles.muted}>{tx(t, "hint")}</Text>
      {registry.state !== "ready" && (
        <View style={styles.row}>
          <Text style={registry.state === "error" ? styles.error : styles.muted}>
            {tx(t, `state_${registry.state}`)}
          </Text>
          {registry.state === "error" && (
            <Button size="sm" variant="ghost" onPress={refresh}>
              {tx(t, "retry")}
            </Button>
          )}
        </View>
      )}
      <FormTextInput
        accessibilityLabel={tx(t, "search")}
        placeholder={tx(t, "search")}
        onChangeText={setQuery}
        size="sm"
      />
      {rows.length === 0 && <Text style={styles.muted}>{tx(t, "empty")}</Text>}
      {rows.map((row) => (
        <PresetItem key={row.preset.id} row={row} ready={ready && active} onChoose={choose} />
      ))}
      {open ? (
        <presets.AddSheet
          serverId={serverId}
          computerName={presets.computerName(serverId)}
          target={open}
          visible={active && ready}
          existingNames={names}
          onClose={close}
          onSave={save}
        />
      ) : null}
    </View>
  );
}

function PresetItem({
  row,
  ready,
  onChoose,
}: {
  row: PresetRow;
  ready: boolean;
  onChoose(row: PresetRow): void;
}) {
  const { t } = useTranslation();
  const { preset } = row;
  const press = useCallback(() => onChoose(row), [onChoose, row]);
  return (
    <View style={styles.record} testID={`bots-preset-${preset.id}`}>
      <View style={styles.card}>
        <ConnectionBrandTile name={preset.id} />
        <View style={styles.cardBody}>
          <Text style={styles.title} numberOfLines={1}>
            {preset.name}
          </Text>
          <Text style={styles.muted} numberOfLines={1}>
            {row.status === "added"
              ? tx(t, "added", { server: row.serverName ?? preset.name })
              : tx(t, row.status === "unavailable" ? "unavailable" : "available")}
          </Text>
        </View>
      </View>
      <Text style={styles.muted}>{tx(t, "server", { host: preset.officialHost })}</Text>
      <Text style={styles.muted}>{tx(t, `auth_${preset.auth}`, { name: preset.name })}</Text>
      {preset.reads.length > 0 && (
        <Text style={styles.muted}>
          {tx(t, "reads", { list: capabilityList(t, preset.reads) })}
        </Text>
      )}
      {preset.writes.length > 0 ? (
        <Text style={styles.muted}>
          {tx(t, "writes", { list: capabilityList(t, preset.writes) })} {tx(t, "writesOff")}
        </Text>
      ) : (
        <Text style={styles.muted}>{tx(t, "readOnly")}</Text>
      )}
      {row.status === "available" && (
        <View style={styles.row}>
          <Button
            size="sm"
            variant="outline"
            disabled={!ready}
            accessibilityLabel={tx(t, "addLabel", { name: preset.name })}
            onPress={press}
          >
            {tx(t, "add")}
          </Button>
        </View>
      )}
    </View>
  );
}
