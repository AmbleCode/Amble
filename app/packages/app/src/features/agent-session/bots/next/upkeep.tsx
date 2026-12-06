// The Memory and Skills places in the new Bots layout: what a Bot remembers, the skills the Bots
// offer, and one skill, as shared screens over the host's Bot knowledge (`seams/api/memory.ts` and
// `seams/api/skills.ts`).
//
// Apps (what one Bot can use) and Connections (the computer's own list) are read here too: a
// connection is added, switched on and answered for in Amble's connection settings, never from a
// shared screen, so this place only shows them and points to where they are changed.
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
import { BotsSlackAssociation } from "../connections/slack-association";
import { RunAuditSection } from "../run-audit";
import { BotsCuratorSection } from "../hermes";
import { EmptyState, Text } from "../kit/components";
import { router, SharedScreen, type SharedLocation } from "../kit/compat/expo-router";
import { botsColor } from "../kit/tokens";
import type { Dot, DotsData } from "../model";
import { scopeMemoriesTo } from "../seams/api/memory";
import { SHARED_SCREENS } from "./screens";
import { ToolReview } from "./tool-review";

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
  openInCurrent,
}: {
  botId: string | null;
  openInCurrent(botId?: string): void;
}) {
  const { t } = useBotsStrings();
  const review = useCallback(() => openInCurrent(botId ?? undefined), [botId, openInCurrent]);
  const back = useCallback(() => router.back(), []);
  const actions = useMemo(
    () => (
      <View style={styles.actions}>
        <Button onPress={review} testID="bots-next-skill-review">
          {t("Review what Bots learned in the current layout")}
        </Button>
        <Button variant="ghost" onPress={back} testID="bots-next-skill-back">
          {t("Back")}
        </Button>
      </View>
    ),
    [back, review, t],
  );
  return (
    <EmptyState
      icon={BookOpen}
      title={t("A Bot's skills change when it proposes one")}
      description={t(
        "A Bot learns a skill by proposing it, and it is yours to approve or decline. Proposals are reviewed with what the Bot learned, in the current layout for now.",
      )}
      testID="bots-next-skill-changes"
      action={actions}
    />
  );
}

/** The button to the learning review, which still lives in the current layout. */
function ReviewLearned({
  botId,
  label,
  testID,
  openInCurrent,
}: {
  botId: string | null;
  label: string;
  testID: string;
  openInCurrent(botId?: string): void;
}) {
  const open = useCallback(() => openInCurrent(botId ?? undefined), [botId, openInCurrent]);
  return (
    <View style={styles.footerRow}>
      <Button variant="ghost" size="sm" onPress={open} testID={testID}>
        {label}
      </Button>
    </View>
  );
}

/** Below Skills: skill upkeep (the curator) and the way to the learning review. */
function SkillsFooter({
  hostId,
  botId,
  openInCurrent,
}: {
  hostId: string | null;
  botId: string | null;
  openInCurrent(botId?: string): void;
}) {
  const { t } = useBotsStrings();
  return (
    <View style={styles.footer} testID="bots-next-skills-footer">
      <ReviewLearned
        botId={botId}
        label={t("Review what Bots learned in the current layout")}
        testID="bots-next-skills-review"
        openInCurrent={openInCurrent}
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
 * Below Apps: the computer's connections list, the Bot's Slack channel association, and the ways
 * to the places where connections are changed (the Bot's own settings, and the tool review with
 * each tool's Enabled and Ask first switches).
 */
function AppsFooter({
  data,
  bot,
  reviewTools,
  showSettings,
}: {
  data: DotsData;
  bot: Dot | null;
  reviewTools(): void;
  showSettings(botId: string): void;
}) {
  const { t } = useBotsStrings();
  const listConnections = useCallback(() => router.navigate({ pathname: "/connections" }), []);
  const settings = useCallback(() => bot && showSettings(bot.id), [bot, showSettings]);
  const serverId = bot?.computerBinding?.serverId ?? null;
  return (
    <ScrollView style={styles.upkeep} testID="bots-next-apps-footer">
      <View style={styles.footerRow}>
        <Button variant="ghost" size="sm" onPress={listConnections} testID="bots-next-apps-list">
          {t("Connections on this computer")}
        </Button>
        {bot ? (
          <Button variant="ghost" size="sm" onPress={settings} testID="bots-next-apps-settings">
            {t("Change what this Bot may use")}
          </Button>
        ) : null}
        {bot ? (
          <Button variant="ghost" size="sm" onPress={reviewTools} testID="bots-next-apps-tools">
            {t("Review each tool")}
          </Button>
        ) : null}
      </View>
      {bot && serverId ? (
        <BotsSlackAssociation
          key={`${serverId}:${bot.id}`}
          serverId={serverId}
          data={data}
          dot={bot}
        />
      ) : null}
    </ScrollView>
  );
}

/**
 * Below Activity: the run audit (the Owner's record of what a Bot did, with CSV and Ask) for the
 * Bot's computer, which draws nothing unless that computer keeps it and this person owns it; and
 * the way to the rest of the activity (scheduled work and what every Bot did) where it still lives.
 */
function ActivityFooter({
  bot,
  openInCurrent,
}: {
  bot: Dot | null;
  openInCurrent(botId?: string): void;
}) {
  const { t } = useBotsStrings();
  const everything = useCallback(() => openInCurrent(bot?.id), [bot, openInCurrent]);
  const serverId = bot?.computerBinding?.serverId ?? null;
  return (
    <ScrollView style={styles.upkeep} testID="bots-next-activity-footer">
      <View style={styles.footerRow}>
        <Button variant="ghost" size="sm" onPress={everything} testID="bots-next-activity-all">
          {t("Scheduled and all activity in the current layout")}
        </Button>
      </View>
      {serverId ? <RunAuditSection key={serverId} serverId={serverId} /> : null}
    </ScrollView>
  );
}

/** Below the computer's connections list: the way back to the Bot's Apps. */
function ConnectionsFooter() {
  const { t } = useBotsStrings();
  const back = useCallback(() => router.back(), []);
  return (
    <View style={styles.footerRow}>
      <Button variant="ghost" size="sm" onPress={back} testID="bots-next-connections-back">
        {t("Back")}
      </Button>
    </View>
  );
}

/** The place's heading: what it is and, where it is about one Bot, whose. */
function placeHeading(t: BotsT, view: SharedLocation["view"], bot: Dot | null): string {
  const name = bot?.name;
  switch (view) {
    case "memory":
      return name ? t("{{name}}'s memory", { name }) : t("Memory");
    case "plugins":
      return name ? t("{{name}}'s apps", { name }) : t("Apps");
    case "bot-activity":
      return name ? t("{{name}}'s activity", { name }) : t("Activity");
    case "connections":
      return t("Connections");
    default:
      return t("Skills");
  }
}

/** The shared screen of the place, with the Memory list scoped to the Bot it is about. */
function SharedBody({
  top,
  forBot,
  openInCurrent,
}: {
  top: SharedLocation;
  forBot: string | null;
  openInCurrent(botId?: string): void;
}) {
  const Screen = SHARED_SCREENS[top.view];
  if (top.view === "skill-form") {
    return (
      <SharedScreen location={top}>
        <SkillChangesNote botId={forBot} openInCurrent={openInCurrent} />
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
  openInCurrent(botId?: string): void;
  /** Opens the Bot's settings where its connections are chosen. */
  showSettings(botId: string): void;
  /** Says something in the frame's notice row. */
  notify(message: string): void;
}

export function UpkeepPlace({
  stack,
  data,
  hostId,
  botId,
  openInCurrent,
  showSettings,
  notify,
}: UpkeepPlaceProps) {
  const { t } = useBotsStrings();
  const top = stack.at(-1) ?? SKILLS;
  const forBot = top.params.botId ?? botId;
  const bot = data.dots.find((dot) => dot.id === forBot) ?? null;
  // The Bot whose tools are being reviewed, while the Apps place shows that review instead.
  const [reviewing, setReviewing] = useState<string | null>(null);
  const reviewTools = useCallback(() => setReviewing(bot?.id ?? null), [bot?.id]);
  const endReview = useCallback(() => setReviewing(null), []);
  useEffect(() => {
    if (top.view !== "plugins") setReviewing(null);
  }, [top.view]);
  const reviewOpen = top.view === "plugins" && bot !== null && reviewing === bot.id;
  const body =
    reviewOpen && bot ? (
      <ToolReview data={data} bot={bot} close={endReview} notify={notify} />
    ) : (
      <SharedBody top={top} forBot={forBot} openInCurrent={openInCurrent} />
    );
  const heading =
    reviewOpen && bot ? t("{{name}}'s tools", { name: bot.name }) : placeHeading(t, top.view, bot);
  return (
    <View style={styles.place} testID="bots-next-upkeep-place">
      <View style={styles.heading}>
        <Text variant="label" numberOfLines={1} testID="bots-next-upkeep-heading">
          {heading}
        </Text>
      </View>
      <View style={styles.fill}>{body}</View>
      {top.view === "skills" ? (
        <SkillsFooter hostId={hostId} botId={forBot} openInCurrent={openInCurrent} />
      ) : null}
      {top.view === "plugins" && !reviewOpen ? (
        <View style={styles.footer}>
          <AppsFooter data={data} bot={bot} reviewTools={reviewTools} showSettings={showSettings} />
        </View>
      ) : null}
      {top.view === "bot-activity" ? (
        <View style={styles.footer}>
          <ActivityFooter bot={bot} openInCurrent={openInCurrent} />
        </View>
      ) : null}
      {top.view === "connections" ? (
        <View style={styles.footer}>
          <ConnectionsFooter />
        </View>
      ) : null}
      {top.view === "memory" ? (
        <View style={styles.footer}>
          <ReviewLearned
            botId={forBot}
            label={t("Review what this Bot learned in the current layout")}
            testID="bots-next-memory-review"
            openInCurrent={openInCurrent}
          />
        </View>
      ) : null}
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
}));
