import { useCallback } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import type { ConnectionPresentation } from "./panel-state";
import {
  standingElsewhere,
  standingForTool,
  standingLastUsed,
  standingReference,
  standingToolKey,
  type StandingEntry,
} from "./standing-model";
import { styles } from "./styles";

interface ViewProps {
  view: ConnectionPresentation;
}

/**
 * One standing answer: what it covers, when it last ran, the run-audit reference of that run, and Turn off.
 * The allowed-actions line. The host enforces Turn off; this only asks for it.
 */
function StandingRow({
  view,
  entry,
  withTool,
}: ViewProps & { entry: StandingEntry; withTool: boolean }) {
  const { t } = useTranslation();
  const { active, disabled, turningOff, turnOffStanding } = view;
  const last = standingLastUsed(entry);
  const reference = standingReference(entry);
  const scope = t(`botsStanding.list.scope.${entry.scope}`);
  const busy = turningOff === entry.id;
  const press = useCallback(() => {
    void turnOffStanding(entry);
  }, [turnOffStanding, entry]);
  return (
    <View role="listitem" style={styles.record} testID={`standing-row-${entry.id}`}>
      <Text style={styles.title}>
        {t(`botsStanding.list.kind.${entry.kind}`)} · {scope}
      </Text>
      {withTool && (
        <Text selectable style={styles.muted}>
          {entry.serverName} / {entry.toolName}
        </Text>
      )}
      <Text style={styles.muted}>
        {last === null
          ? t("botsStanding.list.neverUsed")
          : t("botsStanding.list.lastUsed", { time: new Date(last).toLocaleString() })}
        {reference ? ` · ` : ""}
        {reference ? (
          <Text selectable testID={`standing-reference-${entry.id}`}>
            {t("botsStanding.list.reference", { ref: reference })}
          </Text>
        ) : null}
      </Text>
      <View style={styles.row}>
        <Button
          variant="outline"
          disabled={!active || disabled}
          accessibilityLabel={t("botsStanding.list.turnOffFor", {
            scope,
            tool: entry.toolName,
          })}
          testID={`standing-turn-off-${entry.id}`}
          onPress={press}
        >
          {busy ? t("botsStanding.list.turningOff") : t("botsStanding.list.turnOff")}
        </Button>
      </View>
    </View>
  );
}

function StandingNote({ view, toolKey }: ViewProps & { toolKey: string | null }) {
  const { t } = useTranslation();
  const note = view.standingNote;
  if (!note || (toolKey !== null && note.toolKey !== toolKey)) return null;
  if (note.kind === "off")
    return (
      <Text accessibilityLiveRegion="polite" style={styles.muted} testID="standing-note">
        {t("botsStanding.list.turnedOff")}
      </Text>
    );
  return (
    <Text accessibilityRole="alert" style={styles.error} testID="standing-note">
      {note.kind === "denied"
        ? t("botsStanding.list.denied")
        : t("botsStanding.list.failed", { code: note.code })}
    </Text>
  );
}

/** Beside one tool, under its Ask-first switch. Nothing is drawn when the tool has no standing answer. */
export function ToolStanding({
  view,
  serverName,
  toolName,
}: ViewProps & { serverName: string; toolName: string }) {
  const standing = view.standing;
  const key = standingToolKey(serverName, toolName);
  const entries =
    standing.support === "listed" ? standingForTool(standing.entries, serverName, toolName) : [];
  const note = view.standingNote?.toolKey === key;
  if (!entries.length && !note) return null;
  return (
    <View accessibilityRole="list" style={styles.section}>
      {entries.map((entry) => (
        <StandingRow key={entry.id} view={view} entry={entry} withTool={false} />
      ))}
      <StandingNote view={view} toolKey={key} />
    </View>
  );
}

/**
 * The panel-level list: the answers whose tool is not on screen, the empty state, and the unreadable
 * state. Absent on a host that sends no list.
 */
export function ConnectionStanding({ view }: ViewProps) {
  const { t } = useTranslation();
  const { standing, state, standingNote } = view;
  if (standing.support === "none") return null;
  const catalog = state.catalog;
  const others =
    standing.support === "listed"
      ? standingElsewhere(
          standing.entries,
          catalog
            ? { serverName: catalog.serverName, toolNames: catalog.tools.map((tool) => tool.name) }
            : null,
        )
      : [];
  const empty = standing.support === "listed" && standing.entries.length === 0;
  const strayNote =
    !!standingNote &&
    !(
      catalog &&
      catalog.tools.some(
        (tool) => standingToolKey(catalog.serverName, tool.name) === standingNote.toolKey,
      )
    );
  if (!others.length && !empty && standing.support !== "unavailable" && !strayNote) return null;
  return (
    <View style={styles.section} testID="standing-section">
      <Text accessibilityRole="header" style={styles.title}>
        {t("botsStanding.list.title")}
      </Text>
      <Text style={styles.muted}>{t("botsStanding.list.hint")}</Text>
      {standing.support === "unavailable" && (
        <Text accessibilityRole="alert" style={styles.error} testID="standing-unavailable">
          {t("botsStanding.list.unavailable", { code: "SONG_CONNECTIONS_UNAVAILABLE" })}
        </Text>
      )}
      {empty && (
        <Text style={styles.muted} testID="standing-empty">
          {t("botsStanding.list.empty")}
        </Text>
      )}
      {!!others.length && (
        <View accessibilityRole="list" style={styles.section}>
          <Text style={styles.muted}>{t("botsStanding.list.otherTools")}</Text>
          {others.map((entry) => (
            <StandingRow key={entry.id} view={view} entry={entry} withTool />
          ))}
        </View>
      )}
      {strayNote && <StandingNote view={view} toolKey={null} />}
    </View>
  );
}
