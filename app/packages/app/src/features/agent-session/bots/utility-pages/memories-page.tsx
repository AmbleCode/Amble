import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import { useTranslation } from "react-i18next";
import type { BotSpecialistMemory } from "@getpaseo/protocol/bot-knowledge";
import { Button } from "@/components/ui/button";
import { PressHighlight } from "@/components/ui/press-highlight";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { SearchField } from "@/components/ui/search-field";
import { settingsStyles } from "@/styles/settings";
import { DotMascot } from "../mascot";
import type { Dot, DotsData } from "../model";
import { botAgentLinks } from "./activity-model";
import { useHosts } from "@/runtime/host-runtime";
import { hostDisplayName } from "@/hosts/host-display-name";
import { AgentMemoryControls } from "@/features/knowledge-and-memory/agent-memory";
import { matchesMemorySearch } from "../person-memory/model";
import { BotsPersonFacts, type BotsPersonFactsPort } from "../person-memory/panel";
import { BotsStandingIntents } from "../standing-intents/panel";

/** Reads one conversation's saved memories; null when its computer cannot answer. */
export type BotsMemoryLoader = (
  serverId: string,
  agentId: string,
) => Promise<BotSpecialistMemory[] | null>;

type LoadState = "idle" | "loading" | "ready" | "partial" | "unavailable";
interface BotMemory {
  dotId: string;
  memory: BotSpecialistMemory;
}

/** Each bot's saved memories, read from its newest linked conversation. Read-only. */
function useBotMemories(data: DotsData, active: boolean, loadMemories?: BotsMemoryLoader) {
  // Keyed by identity so an unrelated data change does not re-read every computer.
  const linkKey = JSON.stringify(botAgentLinks(data));
  const links = useMemo(() => JSON.parse(linkKey) as ReturnType<typeof botAgentLinks>, [linkKey]);
  const [memories, setMemories] = useState<BotMemory[]>([]);
  const [state, setState] = useState<LoadState>("idle");
  const [attempt, setAttempt] = useState(0);
  // The host rebuilds its action set on unrelated changes, so the loader's identity is not a
  // reason to re-read and flash "Loading". Only availability, links and Refresh re-run the read.
  const loaderRef = useRef(loadMemories);
  loaderRef.current = loadMemories;
  const hasLoader = !!loadMemories;
  useEffect(() => {
    if (!active || !links.length) return undefined;
    if (!hasLoader) {
      setState("unavailable");
      return undefined;
    }
    let current = true;
    setState("loading");
    void Promise.all(
      links.map(async (link) => {
        try {
          const loaded = await loaderRef.current?.(link.serverId, link.agentId);
          return loaded ? loaded.map((memory) => ({ dotId: link.dotId, memory })) : null;
        } catch {
          return null;
        }
      }),
    ).then((results) => {
      if (!current) return undefined;
      const loaded = results.filter((entry) => entry !== null);
      setMemories(loaded.flat().filter((entry) => !entry.memory.deleted));
      if (loaded.length === results.length) setState("ready");
      else setState(loaded.length ? "partial" : "unavailable");
      return undefined;
    });
    return () => {
      current = false;
    };
  }, [active, links, attempt, hasLoader]);
  const refresh = useCallback(() => setAttempt((value) => value + 1), []);
  return { memories, state: links.length ? state : ("ready" as LoadState), refresh };
}

function MemoryCard({
  entry,
  dot,
  open,
}: {
  entry: BotMemory;
  dot: Dot | undefined;
  open(dotId: string): void;
}) {
  const { t } = useTranslation();
  const { memory } = entry;
  const botName = dot?.name.trim() || t("Unnamed bot");
  const press = useCallback(() => open(entry.dotId), [open, entry.dotId]);
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={t("Open memory {{title}} for {{name}}", {
        title: memory.title,
        name: botName,
      })}
      onPress={press}
      style={styles.memoryCard}
      testID={`bot-memory-${memory.id}`}
    >
      <Text style={settingsStyles.rowTitle} numberOfLines={2}>
        {memory.title}
      </Text>
      <Text style={styles.memoryText} numberOfLines={4}>
        {memory.text}
      </Text>
      <Text style={settingsStyles.rowHint} numberOfLines={1}>
        {t("botsPersonMemory.botOnly", { defaultValue: "This Bot only" })} ·{" "}
        {memory.origin.method === "explicit-save"
          ? t("botsPersonMemory.botSourceOwner", { defaultValue: "Added by you" })
          : t("botsPersonMemory.botSourceBot", { defaultValue: "Picked up by the Bot" })}
      </Text>
      <View style={styles.memoryFooter}>
        <DotMascot identity={entry.dotId} small />
        <Text style={[settingsStyles.rowHint, styles.footerName]} numberOfLines={1}>
          {botName}
        </Text>
        <View style={[styles.dot, memory.enabled ? styles.dotOn : styles.dotOff]} />
        <Text style={settingsStyles.rowHint}>
          {memory.enabled ? t("Recall on") : t("Recall off")}
        </Text>
      </View>
    </PressHighlight>
  );
}

function MemoriesGrid({
  data,
  active,
  openMemories,
  loadMemories,
  query,
}: {
  data: DotsData;
  active: boolean;
  openMemories(dotId: string): void;
  loadMemories?: BotsMemoryLoader;
  query: string;
}) {
  const { t } = useTranslation();
  const { memories, state, refresh } = useBotMemories(data, active, loadMemories);
  const shown = memories.filter(({ dotId, memory }) => {
    const botName = data.dots.find((dot) => dot.id === dotId)?.name ?? "";
    return matchesMemorySearch(query, memory.title, memory.text, botName);
  });
  const trailing = useMemo(
    () => (
      <Button
        size="sm"
        variant="ghost"
        leftIcon={RefreshCw}
        accessibilityLabel={t("Refresh memories")}
        onPress={refresh}
        disabled={state === "loading"}
      />
    ),
    [t, refresh, state],
  );
  let note: string | null = null;
  if (state === "loading") note = t("Loading memories…");
  else if (state === "unavailable")
    note = t("Memories are unavailable until a computer with Bots knowledge support is connected.");
  else if (state === "partial")
    note = t("Some computers are offline, so their memories are not shown.");
  else if (state === "ready" && !memories.length)
    note = t("No saved memories yet. Open a bot below to add one.");
  else if (memories.length && !shown.length)
    note = t("botsPersonMemory.noMatch", { defaultValue: "No memories match your search." });
  return (
    <SettingsSection title={t("Memories")} trailing={trailing}>
      {note ? (
        <View style={settingsStyles.card}>
          <View style={settingsStyles.row}>
            <Text style={settingsStyles.rowHint}>{note}</Text>
          </View>
        </View>
      ) : null}
      {shown.length ? (
        <View style={styles.grid} testID="bot-memories-grid">
          {shown.map((entry) => (
            <MemoryCard
              key={`${entry.dotId}:${entry.memory.id}`}
              entry={entry}
              dot={data.dots.find((dot) => dot.id === entry.dotId)}
              open={openMemories}
            />
          ))}
        </View>
      ) : null}
    </SettingsSection>
  );
}

function RemovedBotRow({
  dot,
  removedAt,
  restore,
  first,
}: {
  dot: Dot;
  removedAt: number;
  restore(dotId: string): void;
  first: boolean;
}) {
  const { t } = useTranslation();
  const name = dot.name.trim() || t("Unnamed bot");
  const press = useCallback(() => restore(dot.id), [restore, dot.id]);
  return (
    <View
      style={[settingsStyles.row, !first && settingsStyles.rowBorder, styles.row]}
      testID={`bot-removed-bot-${dot.id}`}
    >
      <DotMascot identity={dot.id} small />
      <View style={styles.text}>
        <Text style={settingsStyles.rowTitle} numberOfLines={1}>
          {name}
        </Text>
        <Text style={settingsStyles.rowHint} numberOfLines={1}>
          {t("Removed {{time}}", { time: new Date(removedAt).toLocaleString() })}
        </Text>
      </View>
      <Button
        size="sm"
        variant="outline"
        accessibilityLabel={t("Restore {{name}}", { name })}
        onPress={press}
      >
        {t("Restore")}
      </Button>
    </View>
  );
}

function MemoriesBotRow({
  dot,
  open,
  first,
}: {
  dot: Dot;
  open(dotId: string): void;
  first: boolean;
}) {
  const { t } = useTranslation();
  const name = dot.name.trim() || t("Unnamed bot");
  const press = useCallback(() => open(dot.id), [open, dot.id]);
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={t("Memories and research for {{name}}", { name })}
      onPress={press}
      style={[settingsStyles.row, !first && settingsStyles.rowBorder, styles.row]}
      testID={`bot-memories-bot-${dot.id}`}
    >
      <DotMascot identity={dot.id} small />
      <Text style={[settingsStyles.rowTitle, styles.text]} numberOfLines={1}>
        {name}
      </Text>
      <ChevronRight size={16} color={styles.chevron.color} />
    </PressHighlight>
  );
}

/**
 * Memories & research: every saved memory as a card (opening one opens its bot's memories,
 * where it is edited), bots you removed with Restore, then each current bot's memories and
 * research. Restoring brings the bot back as it was; its earlier conversations are linked again
 * by id.
 */
export function BotsMemoriesPage({
  data,
  active,
  restoreBot,
  openMemories,
  loadMemories,
  personFacts,
}: {
  data: DotsData;
  active: boolean;
  restoreBot(dotId: string): void;
  openMemories(dotId: string): void;
  loadMemories?: BotsMemoryLoader;
  /** Absent when the app cannot reach a host's facts at all (nothing is shown then). */
  personFacts?: BotsPersonFactsPort;
}) {
  const { t } = useTranslation();
  const removed = data.removedDots ?? [];
  const [query, setQuery] = useState("");
  const search = t("botsPersonMemory.search", { defaultValue: "Search memories" });
  const serverIds = useMemo(
    () => [...new Set(botAgentLinks(data).map((link) => link.serverId))],
    [data],
  );
  // Every computer you can manage, not only those with a Bot: the switches belong to the computer.
  const hosts = useHosts();
  const memoryServerIds = useMemo(
    () => [...new Set([...hosts.map((host) => host.serverId), ...serverIds])],
    [hosts, serverIds],
  );
  const computerNameOf = (serverId: string) => {
    const host = hosts.find((entry) => entry.serverId === serverId);
    return host ? hostDisplayName(host) : serverId;
  };
  const botNames = useMemo(
    () => new Map(data.dots.map((dot) => [dot.id, dot.name.trim() || t("Unnamed bot")])),
    [data.dots, t],
  );
  return (
    <View testID="bot-memories-page">
      <View style={styles.search}>
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder={search}
          clearAccessibilityLabel={t("botsPersonMemory.clearSearch", {
            defaultValue: "Clear search",
          })}
          fullWidth
          clearOnEscape
          testID="bot-memories-search"
        />
      </View>
      {personFacts
        ? serverIds.map((serverId) => (
            <View key={serverId}>
              <BotsPersonFacts
                serverId={serverId}
                computerName={serverIds.length > 1 ? computerNameOf(serverId) : null}
                port={personFacts}
                active={active}
                query={query}
              />
              <BotsStandingIntents
                serverId={serverId}
                port={personFacts}
                active={active}
                botNames={botNames}
              />
            </View>
          ))
        : null}
      {memoryServerIds.map((serverId) => (
        <AgentMemoryControls
          key={serverId}
          serverId={serverId}
          computerName={memoryServerIds.length > 1 ? computerNameOf(serverId) : null}
        />
      ))}
      <MemoriesGrid
        data={data}
        active={active}
        openMemories={openMemories}
        loadMemories={loadMemories}
        query={query}
      />
      <SettingsSection title={t("Previous bots")}>
        <View style={settingsStyles.card}>
          {removed.length ? (
            removed.map((entry, index) => (
              <RemovedBotRow
                key={entry.dot.id}
                dot={entry.dot}
                removedAt={entry.removedAt}
                restore={restoreBot}
                first={index === 0}
              />
            ))
          ) : (
            <View style={settingsStyles.row}>
              <Text style={settingsStyles.rowHint}>
                {t("No removed bots. A bot you remove appears here so you can restore it.")}
              </Text>
            </View>
          )}
        </View>
      </SettingsSection>
      {data.dots.length ? (
        <SettingsSection title={t("Memories & research by bot")} flush>
          <View style={settingsStyles.card}>
            {data.dots.map((dot, index) => (
              <MemoriesBotRow key={dot.id} dot={dot} open={openMemories} first={index === 0} />
            ))}
          </View>
        </SettingsSection>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  search: { marginBottom: theme.spacing[4] },
  row: { gap: theme.spacing[3] },
  text: { flex: 1, minWidth: 0 },
  footerName: { flex: 1, minWidth: 0, marginTop: 0 },
  chevron: { color: theme.colors.foregroundMuted },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[3] },
  memoryCard: {
    flexGrow: 1,
    flexBasis: 240,
    minWidth: 0,
    gap: theme.spacing[2],
    padding: theme.spacing[4],
    backgroundColor: theme.colors.surface1,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
  },
  memoryText: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  memoryFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    marginTop: theme.spacing[1],
  },
  dot: { width: 8, height: 8, borderRadius: theme.borderRadius.full },
  dotOn: { backgroundColor: theme.colors.statusDotSuccess },
  dotOff: { backgroundColor: theme.colors.foregroundMuted },
}));
