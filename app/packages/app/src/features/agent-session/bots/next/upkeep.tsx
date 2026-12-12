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
import { PasswordManagers } from "@/features/connections/service-connections/password-managers";
import { SavedSignIns } from "@/features/connections/service-connections/saved-sign-ins";
import { BotsSlackAssociation } from "../connections/slack-association";
import { RunAuditSection } from "../run-audit";
import { BotsCuratorSection } from "../hermes";
import { EmptyState, Text } from "../kit/components";
import { router, SharedScreen, type SharedLocation } from "../kit/compat/expo-router";
import { botsColor } from "../kit/tokens";
import type { Dot, DotsData } from "../model";
import { scopeMemoriesTo } from "../seams/api/memory";
import { SHARED_SCREENS } from "./screens";
import { KnowledgePlace, type KnowledgeTab } from "./knowledge-place";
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

/** The button to the learning review, which still lives in the current layout. */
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

/**
 * The Vault: the website sign-ins the computer remembers, in the same blocks its Connections
 * settings show, so they are listed, forgotten and permitted by their one owner there.
 */
function Vault({ hostId }: { hostId: string | null }) {
  const { t } = useBotsStrings();
  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.vault} testID="bots-next-vault">
      <Text tone="muted">
        {t(
          "Sign-ins you chose to remember when asked to sign in to a site. Passwords stay on the computer.",
        )}
      </Text>
      {hostId ? (
        <>
          <PasswordManagers key={`managers:${hostId}`} serverId={hostId} />
          <SavedSignIns key={`sign-ins:${hostId}`} serverId={hostId} />
        </>
      ) : null}
    </ScrollView>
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
    case "vault":
      return t("Vault");
    default:
      return t("Skills");
  }
}

/** The shared screen of the place, with the Memory list scoped to the Bot it is about. */
function SharedBody({
  top,
  forBot,
  hostId,
  openLearning,
}: {
  top: SharedLocation;
  forBot: string | null;
  hostId: string | null;
  openLearning(botId: string): void;
}) {
  if (top.view === "vault") return <Vault hostId={hostId} />;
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
  openInCurrent(botId?: string): void;
  /** Opens the Bot's settings where its connections are chosen. */
  showSettings(botId: string): void;
  /** Says something in the frame's notice row. */
  notify(message: string): void;
  /** Shows a Bot's empty start composer in its chat place. Sends nothing. */
  startChat(botId: string): void;
}

/** What takes the place's body over. */
type Overlay =
  | { kind: "tools"; botId: string }
  | { kind: "knowledge"; botId: string; tab: KnowledgeTab };

/** The Bot's tool review or its memories and research, taking the place's body over. */
function useOverlay(
  top: SharedLocation,
  data: DotsData,
  props: Pick<UpkeepPlaceProps, "notify" | "startChat">,
) {
  const { t } = useBotsStrings();
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const openTools = useCallback((id: string) => setOverlay({ kind: "tools", botId: id }), []);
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
  let body: ReactNode = null;
  let heading: string | null = null;
  // Memories and research opens as a modal over the place, which stays as it was.
  let modal: ReactNode = null;
  if (bot && overlay?.kind === "tools") {
    body = <ToolReview data={data} bot={bot} close={end} notify={props.notify} />;
    heading = t("{{name}}'s tools", { name: bot.name });
  } else if (bot && overlay?.kind === "knowledge") {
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
  return { body, heading, modal, openTools, openLearning, openMemories };
}

/** What sits under the place's body: the footer of the view being shown. */
function UpkeepFooter({
  top,
  data,
  bot,
  forBot,
  hostId,
  openInCurrent,
  showSettings,
  overlay,
}: {
  top: SharedLocation;
  data: DotsData;
  bot: Dot | null;
  forBot: string | null;
  hostId: string | null;
  openInCurrent(botId?: string): void;
  showSettings(botId: string): void;
  overlay: Pick<ReturnType<typeof useOverlay>, "openTools" | "openLearning" | "openMemories">;
}) {
  const { t } = useBotsStrings();
  const reviewTools = useCallback(() => bot && overlay.openTools(bot.id), [bot, overlay]);
  if (top.view === "skills")
    return <SkillsFooter hostId={hostId} botId={forBot} openLearning={overlay.openLearning} />;
  if (top.view === "plugins")
    return (
      <View style={styles.footer}>
        <AppsFooter data={data} bot={bot} reviewTools={reviewTools} showSettings={showSettings} />
      </View>
    );
  if (top.view === "bot-activity")
    return (
      <View style={styles.footer}>
        <ActivityFooter bot={bot} openInCurrent={openInCurrent} />
      </View>
    );
  if (top.view === "connections" || top.view === "vault")
    return (
      <View style={styles.footer}>
        <ConnectionsFooter />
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

export function UpkeepPlace({
  stack,
  data,
  hostId,
  botId,
  openInCurrent,
  showSettings,
  notify,
  startChat,
}: UpkeepPlaceProps) {
  const { t } = useBotsStrings();
  const top = stack.at(-1) ?? SKILLS;
  const forBot = top.params.botId ?? botId;
  const bot = data.dots.find((dot) => dot.id === forBot) ?? null;
  const overlay = useOverlay(top, data, { notify, startChat });
  const covered = overlay.body !== null;
  return (
    <View style={styles.place} testID="bots-next-upkeep-place">
      <View style={styles.heading}>
        <Text variant="label" numberOfLines={1} testID="bots-next-upkeep-heading">
          {overlay.heading ?? placeHeading(t, top.view, bot)}
        </Text>
      </View>
      <View style={styles.fill}>
        {overlay.modal}
        {overlay.body ?? (
          <SharedBody
            top={top}
            forBot={forBot}
            hostId={hostId}
            openLearning={overlay.openLearning}
          />
        )}
      </View>
      {covered ? null : (
        <UpkeepFooter
          top={top}
          data={data}
          bot={bot}
          forBot={forBot}
          hostId={hostId}
          openInCurrent={openInCurrent}
          showSettings={showSettings}
          overlay={overlay}
        />
      )}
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
