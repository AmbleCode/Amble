// The Memory and Skills places in the new Bots layout: what a Bot remembers, the skills the Bots
// offer, and one skill, as shared screens over the host's Bot knowledge (`seams/api/memory.ts` and
// `seams/api/skills.ts`).
//
// Activity is the Bot's own list of what it is doing, has lined up and has finished; it stops work
// only through the seams' existing, guarded stop of a hand-off.
//
// Memory is read, added, switched off and deleted here, for one Bot at a time; deleting asks
// first, as it always has. A skill is only read here. It changes when a Bot proposes one and the
// person decides in the learning review, so "New skill" lands on a note that says so and opens
// that review, and no screen writes a skill. Under Skills sits skill upkeep (the curator), which
// shows only for the Owner on a computer that offers it.
import { BookOpen } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { BotsT } from "../kit/strings";
import { useBotsStrings } from "../kit/strings";
import { ScrollView, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { queryClient } from "@/data/query-client";
import { RunAuditSection } from "../run-audit";
import { BotsCuratorSection } from "../hermes";
import { EmptyState, Text } from "../kit/components";
import { router, SharedScreen, type SharedLocation } from "../kit/compat/expo-router";
import { botsColor } from "../kit/tokens";
import type { Dot, DotsData } from "../model";
import { scopeMemoriesTo } from "../seams/api/memory";
import { SHARED_SCREENS } from "./screens";
import { KnowledgePlace, type KnowledgeTab } from "./knowledge-place";

const NO_PARAMS: Readonly<Record<string, string>> = {};
/** The key the shared Memory screen reads its list under. */
const MEMORY_KEY = ["memories"];
const SKILLS: SharedLocation = { view: "skills", params: NO_PARAMS };

/** Memory read for one Bot: the list, and a new memory, are that Bot's until the place goes. */
function ScopedMemory({ botId, children }: { botId: string | null; children: ReactNode }) {
  const [scoped, setScoped] = useState(false);
  useEffect(() => {
    // What was read for another Bot (or for none) is not this Bot's: forget it, then scope.
    queryClient.removeQueries({ queryKey: MEMORY_KEY });
    const clear = scopeMemoriesTo(botId);
    setScoped(true);
    return () => {
      clear();
      queryClient.removeQueries({ queryKey: MEMORY_KEY });
      setScoped(false);
    };
  }, [botId]);
  return scoped ? children : null;
}

/** Where "New skill" lands: skills change by proposal, so this says so and opens the review. */
function SkillChangesNote({
  botId,
  openLearning,
}: {
  botId: string | null;
  openLearning(botId: string): void;
}) {
  const { t } = useBotsStrings();
  const review = useCallback(() => botId && openLearning(botId), [botId, openLearning]);
  const back = useCallback(() => router.back(), []);
  const actions = useMemo(
    () => (
      <View style={styles.actions}>
        <Button onPress={review} disabled={!botId} testID="bots-next-skill-review">
          {t("Review what Bots learned")}
        </Button>
        <Button variant="ghost" onPress={back} testID="bots-next-skill-back">
          {t("Back")}
        </Button>
      </View>
    ),
    [back, botId, review, t],
  );
  return (
    <EmptyState
      icon={BookOpen}
      title={t("A Bot's skills change when it proposes one")}
      description={t(
        "A Bot learns a skill by proposing it, and it is yours to approve or decline. Proposals are reviewed with what the Bot learned.",
      )}
      testID="bots-next-skill-changes"
      action={actions}
    />
  );
}

/** The button to the learning review. */
function ReviewLearned({
  botId,
  label,
  testID,
  openLearning,
}: {
  botId: string | null;
  label: string;
  testID: string;
  openLearning(botId: string): void;
}) {
  const open = useCallback(() => botId && openLearning(botId), [botId, openLearning]);
  return (
    <View style={styles.footerRow}>
      <Button variant="ghost" size="sm" onPress={open} disabled={!botId} testID={testID}>
        {label}
      </Button>
    </View>
  );
}

/** Below Skills: skill upkeep (the curator) and the way to the learning review. */
function SkillsFooter({
  hostId,
  botId,
  openLearning,
}: {
  hostId: string | null;
  botId: string | null;
  openLearning(botId: string): void;
}) {
  const { t } = useBotsStrings();
  return (
    <View style={styles.footer} testID="bots-next-skills-footer">
      <ReviewLearned
        botId={botId}
        label={t("Review what Bots learned")}
        testID="bots-next-skills-review"
        openLearning={openLearning}
      />
      {hostId ? (
        <ScrollView style={styles.upkeep} testID="bots-next-skills-upkeep">
          <BotsCuratorSection serverId={hostId} />
        </ScrollView>
      ) : null}
    </View>
  );
}

/**
 * Below Activity: the run audit (the Owner's record of what a Bot did, with CSV and Ask) for the
 * Bot's computer, which draws nothing unless that computer keeps it and this person owns it.
 */
function ActivityFooter({ bot }: { bot: Dot | null }) {
  const serverId = bot?.computerBinding?.serverId ?? null;
  if (!serverId) return null;
  return (
    <ScrollView style={styles.upkeep} testID="bots-next-activity-footer">
      <RunAuditSection key={serverId} serverId={serverId} />
    </ScrollView>
  );
}

/** The place's heading: what it is and, where it is about one Bot, whose. */
function placeHeading(t: BotsT, view: SharedLocation["view"], bot: Dot | null): string {
  const name = bot?.name;
  switch (view) {
    case "memory":
      return name ? t("{{name}}'s memory", { name }) : t("Memory");
    case "bot-activity":
      return name ? t("{{name}}'s activity", { name }) : t("Activity");
    default:
      return t("Skills");
  }
}

/** The shared screen of the place, with the Memory list scoped to the Bot it is about. */
function SharedBody({
  top,
  forBot,
  openLearning,
}: {
  top: SharedLocation;
  forBot: string | null;
  openLearning(botId: string): void;
}) {
  const Screen = SHARED_SCREENS[top.view];
  if (top.view === "skill-form") {
    return (
      <SharedScreen location={top}>
        <SkillChangesNote botId={forBot} openLearning={openLearning} />
      </SharedScreen>
    );
  }
  if (!Screen) return null;
  const screen = (
    <SharedScreen location={top}>
      <Screen />
    </SharedScreen>
  );
  if (top.view !== "memory") return screen;
  return (
    <ScopedMemory key={forBot ?? "all"} botId={forBot}>
      {screen}
    </ScopedMemory>
  );
}

export interface UpkeepPlaceProps {
  /** The shared stack; its top is Memory, Skills, a skill, or the skill form. */
  stack: readonly SharedLocation[];
  data: DotsData;
  hostId: string | null;
  /** The Bot shown beside the place, which Memory is about unless a Bot was named. */
  botId: string | null;
  /** Opens the Bot's settings where its connections are chosen. */
  showSettings(botId: string): void;
  /** Says something in the frame's notice row. */
  notify(message: string): void;
  /** Shows a Bot's empty start composer in its chat place. Sends nothing. */
  startChat(botId: string): void;
}

/** What takes the place's body over. */
interface Overlay {
  kind: "knowledge";
  botId: string;
  tab: KnowledgeTab;
}

/** The Bot's memories and research, opened over the place. */
function useOverlay(
  top: SharedLocation,
  data: DotsData,
  props: Pick<UpkeepPlaceProps, "notify" | "startChat">,
) {
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const openLearning = useCallback(
    (id: string) => setOverlay({ kind: "knowledge", botId: id, tab: "learning" }),
    [],
  );
  const openMemories = useCallback(
    (id: string) => setOverlay({ kind: "knowledge", botId: id, tab: "memories" }),
    [],
  );
  const end = useCallback(() => setOverlay(null), []);
  // Leaving the place, or moving to another view of it, ends the overlay.
  useEffect(() => setOverlay(null), [top.view]);
  const bot = overlay ? data.dots.find((dot) => dot.id === overlay.botId) : undefined;
  // Memories and research opens as a modal over the place, which stays as it was.
  let modal: ReactNode = null;
  if (bot && overlay) {
    modal = (
      <KnowledgePlace
        data={data}
        bot={bot}
        tab={overlay.tab}
        close={end}
        notify={props.notify}
        startChat={props.startChat}
      />
    );
  }
  return { modal, openLearning, openMemories };
}

/** What sits under the place's body: the footer of the view being shown. */
function UpkeepFooter({
  top,
  bot,
  forBot,
  hostId,
  overlay,
}: {
  top: SharedLocation;
  bot: Dot | null;
  forBot: string | null;
  hostId: string | null;
  overlay: Pick<ReturnType<typeof useOverlay>, "openLearning" | "openMemories">;
}) {
  const { t } = useBotsStrings();
  if (top.view === "skills")
    return <SkillsFooter hostId={hostId} botId={forBot} openLearning={overlay.openLearning} />;
  if (top.view === "bot-activity")
    return (
      <View style={styles.footer}>
        <ActivityFooter bot={bot} />
      </View>
    );
  if (top.view === "memory")
    return (
      <View style={styles.footer}>
        <ReviewLearned
          botId={forBot}
          label={t("Memories & research")}
          testID="bots-next-memory-research"
          openLearning={overlay.openMemories}
        />
        <ReviewLearned
          botId={forBot}
          label={t("Review what this Bot learned")}
          testID="bots-next-memory-review"
          openLearning={overlay.openLearning}
        />
      </View>
    );
  return null;
}

export function UpkeepPlace({ stack, data, hostId, botId, notify, startChat }: UpkeepPlaceProps) {
  const { t } = useBotsStrings();
  const top = stack.at(-1) ?? SKILLS;
  const forBot = top.params.botId ?? botId;
  const bot = data.dots.find((dot) => dot.id === forBot) ?? null;
  const overlay = useOverlay(top, data, { notify, startChat });
  return (
    <View style={styles.place} testID="bots-next-upkeep-place">
      <View style={styles.heading}>
        <Text variant="label" numberOfLines={1} testID="bots-next-upkeep-heading">
          {placeHeading(t, top.view, bot)}
        </Text>
      </View>
      <View style={styles.fill}>
        {overlay.modal}
        <SharedBody top={top} forBot={forBot} openLearning={overlay.openLearning} />
      </View>
      <UpkeepFooter top={top} bot={bot} forBot={forBot} hostId={hostId} overlay={overlay} />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  place: { flex: 1, minWidth: 0, minHeight: 0, backgroundColor: botsColor(theme, "background") },
  fill: { flex: 1, minHeight: 0 },
  heading: {
    paddingHorizontal: theme.spacing[3],
    paddingTop: theme.spacing[2],
  },
  actions: { alignItems: "center", gap: theme.spacing[2] },
  footer: {
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: botsColor(theme, "border"),
  },
  footerRow: {
    alignItems: "flex-start",
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[2],
  },
  upkeep: { maxHeight: 320 },
  vault: { padding: theme.spacing[3], gap: theme.spacing[3] },
}));
