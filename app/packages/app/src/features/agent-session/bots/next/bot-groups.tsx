// The list of Bots under project headings. A Bot is listed under every project
// it is in, then under Other; a heading folds on this device, and its menu opens the team chat,
// moves the heading or opens the project's settings. Bots that need the person or are working stay
// at the top, so folding a heading can never hide an approval. It is Amble's own heading model and
// fold store (the ones Bots has always used), so there is no second grouping: a heading is a
// project. With no Bot at rest in a project the list is the plain list of Bots.
import { useCallback, useContext, useMemo, type ReactNode } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { BotListArrangement, BotTileDetails, type BotListEntry } from "../kit/components";
import { dotsRepository as repository } from "../device-store";
import type { HubItem } from "../bots-overview/hub-model";
import type { Dot, DotsData } from "../model";
import {
  ProjectHeadingRow,
  ProjectRowActions,
  type ProjectHeadingActions,
} from "../project-headings/heading-row";
import { useBotHeadingFoldStore } from "../project-headings/folded-store";
import { moveBotsProject, projectHeadings } from "../project-headings/model";
import { reorderBotsInDeviceOrder } from "./bot-order";

export interface BotGroupsProps {
  data: DotsData;
  /** A project's team chat. */
  openTeamChat(projectId: string): void;
  /** A project's settings, where it is renamed or removed. */
  editProject(projectId: string): void;
  children: ReactNode;
}

/** A Bot the person must look at or that is working stays above the headings. */
const ACTIVE = new Set(["needs_input", "failed", "running"]);

/** A Bot this device does not hold has no project; only its id is needed to list it. */
function restingItem(bot: { id: string }, dots: readonly Dot[]): HubItem {
  const dot = dots.find((row) => row.id === bot.id) ?? ({ id: bot.id, name: "" } as Dot);
  return { dot, bucket: "ready", reason: "idle", draft: null, chat: null };
}

export function BotGroups({ data, openTeamChat, editProject, children }: BotGroupsProps) {
  const detailOf = useContext(BotTileDetails);
  const folded = useBotHeadingFoldStore((state) => state.folded);
  const toggle = useBotHeadingFoldStore((state) => state.toggle);
  const move = useCallback(
    (projectId: string, step: -1 | 1, shown: readonly string[]) =>
      void repository.change((current) => moveBotsProject(current, projectId, step, shown)),
    [],
  );
  const actions = useMemo<ProjectHeadingActions>(
    () => ({ openTeamChat, move, editProject }),
    [editProject, move, openTeamChat],
  );
  const projects = data.projects;
  const dots = data.dots;
  // A drag among Bots saves this device's order, which both layouts read.
  const reorder = useCallback(
    (ids: string[]) => void repository.change((current) => reorderBotsInDeviceOrder(current, ids)),
    [],
  );
  const arrange = useMemo(
    () =>
      function arrangeBots<Bot extends { id: string }>(bots: readonly Bot[]): BotListEntry<Bot>[] {
        const active = bots.filter((bot) => ACTIVE.has(detailOf?.(bot.id)?.bucket ?? ""));
        const resting = bots.filter((bot) => !active.includes(bot));
        const headings = projectHeadings(
          resting.map((bot) => restingItem(bot, dots)),
          projects ?? [],
        );
        if (!headings) return bots.length ? [{ kind: "group", key: "bots", bots, reorder }] : [];
        const byId = new Map(bots.map((bot) => [bot.id, bot]));
        const shown = headings.flatMap((heading) => (heading.project ? [heading.project.id] : []));
        const entries: BotListEntry<Bot>[] = active.length
          ? [{ kind: "group", key: "active", bots: active, reorder }]
          : [];
        for (const heading of headings) {
          const isFolded = folded.includes(heading.key);
          entries.push({
            kind: "heading",
            key: `heading/${heading.key}`,
            node: (
              // The same side inset as a Bot's tile, so a project's Bots line up under its name.
              <View style={styles.heading}>
                <ProjectHeadingRow
                  heading={heading}
                  folded={isFolded}
                  toggle={toggle}
                  shown={shown}
                  actions={actions}
                />
              </View>
            ),
          });
          if (isFolded) continue;
          const members = heading.items.flatMap((item) => byId.get(item.dot.id) ?? []);
          if (members.length)
            entries.push({ kind: "group", key: `${heading.key}/bots`, bots: members, reorder });
        }
        return entries;
      },
    [actions, detailOf, dots, folded, projects, reorder, toggle],
  );
  return (
    <ProjectRowActions.Provider value={actions}>
      <BotListArrangement.Provider value={arrange}>{children}</BotListArrangement.Provider>
    </ProjectRowActions.Provider>
  );
}

const styles = StyleSheet.create((theme) => ({
  heading: { paddingLeft: theme.spacing[4], paddingRight: theme.spacing[2] },
}));
