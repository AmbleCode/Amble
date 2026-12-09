// What Bots' check-ins found that needs the person. Amble's check-ins are routines (`seams/api/routines.ts`)
// that report in their chats; the host records each run, and the newest run of each check-in that
// said something needs the person is one item here. The list is read from the host's own schedule
// records and nothing is stored for it. Start never sends: it puts the text in the person's own
// unsent message in that Bot's chat. Hide is remembered on this device only.
import type {
  CheckInItem,
  CheckInItemPage,
  ListCheckInItemsParams,
} from "../../upstream/base/mobile/src/api/generated/model";
import { getDeviceCheckInDismissals } from "../../check-ins/dismissals";
import {
  checkInItems,
  checkInRow,
  isCheckInSchedule,
  itemDismissalKey,
  latestResult,
  type CheckInItem as DeviceItem,
} from "../../check-ins/model";
import { stageWorkOnIt } from "../../check-ins/work-on-it";
import { dotsRepository } from "../../device-store";
import { ApiError, notAvailable } from "../errors";
import { askHost, currentSeamHost, requireHost } from "../host";
import { botByAgent, page, readBotsDocument } from "./shared";
import { keepAsWritten } from "../../kit/strings/own-words";

/** What each listed item needs to be started: the Bot and its agent, kept from the last read. */
const listed = new Map<string, { item: DeviceItem; botId: string; agentId: string }>();

function toApi(item: DeviceItem, botId: string): CheckInItem {
  keepAsWritten(item.subject, item.text);
  return {
    id: item.key,
    botId,
    checkInId: item.scheduleId,
    title: item.subject,
    detail: item.text,
    sourceApp: null,
    sourceRef: null,
    sourceLink: null,
    status: "open",
    pingId: null,
    deliveredAt: null,
    resolvedAt: null,
    createdAt: item.at,
  };
}

export async function listCheckInItems(
  _organizationId: string,
  params?: ListCheckInItemsParams,
): Promise<CheckInItemPage> {
  const host = currentSeamHost();
  // With no computer there is nothing to list, and a read never throws for that.
  if (!host) return { checkInItems: [], nextCursor: null };
  const [{ document }, schedules] = await Promise.all([
    readBotsDocument(host),
    askHost((client) => client.scheduleList(), host),
  ]);
  if (schedules.error)
    throw new ApiError("Check-ins could not be read.", 409, "CHECK_INS_UNREADABLE");
  const bots = botByAgent(document);
  const mine = schedules.schedules.filter(
    (schedule) =>
      isCheckInSchedule(schedule) &&
      schedule.target.type === "agent" &&
      bots.has(schedule.target.agentId),
  );
  const hidden = getDeviceCheckInDismissals().getSnapshot();
  const entries = await Promise.all(
    mine.map(async (schedule) => {
      const agentId = schedule.target.type === "agent" ? schedule.target.agentId : "";
      try {
        const inspected = await askHost(
          (client) => client.scheduleInspect({ id: schedule.id }),
          host,
        );
        const runs = inspected.schedule?.runs ?? [];
        return { agentId, row: checkInRow(schedule), result: latestResult(runs) };
      } catch {
        // A check-in whose runs cannot be read lists nothing rather than guessing.
        return { agentId, row: checkInRow(schedule), result: null };
      }
    }),
  );
  const items = checkInItems(entries, hidden);
  const rows = items
    .map((item) => {
      const agentId = entries.find((entry) => entry.row.id === item.scheduleId)?.agentId ?? "";
      const botId = bots.get(agentId);
      if (!botId) return null;
      listed.set(item.key, { item, botId, agentId });
      return toApi(item, botId);
    })
    .filter((row): row is CheckInItem => row !== null)
    .filter((row) => !params?.botId || row.botId === params.botId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const { items: pageItems, nextCursor } = page(rows, params);
  return { checkInItems: pageItems, nextCursor };
}

// Check-ins are routines in Amble; their writes go through the routine seams.
const refuse = (what: string) => async () => {
  throw notAvailable(what);
};
export const createCheckIn = refuse("Check-ins here (use routines)");
export const updateCheckIn = refuse("Check-ins here (use routines)");
export const deleteCheckIn = refuse("Check-ins here (use routines)");
export const runCheckIn = refuse("Check-ins here (use routines)");
export const startCheckInItem = refuse("Starting an item here (use Start on Needs you)");

/**
 * Start: puts the item in the person's own unsent message in that Bot's chat, then takes it off
 * the list. It sends nothing; the person reads it and sends it or deletes it.
 */
export async function workOnCheckInItem(_organizationId: string, itemId: string): Promise<void> {
  const entry = listed.get(itemId);
  if (!entry) throw new ApiError("This item is no longer there.", 404, "CHECK_IN_ITEM_GONE");
  const host = requireHost();
  const data = dotsRepository.getSnapshot().data;
  const chat = data.chats.findLast(
    (row) => row.dotId === entry.botId && row.agentId === entry.agentId,
  );
  const dot = data.dots.find((row) => row.id === entry.botId);
  if (!chat || !dot) throw new ApiError("Open this Bot's chat first.", 409, "CHECK_IN_NO_CHAT");
  try {
    await stageWorkOnIt(
      { serverId: host.serverId, chat, dot, item: entry.item },
      () => requireHost() === host,
    );
  } catch {
    throw new ApiError("Could not add this to your message.", 409, "CHECK_IN_NOT_STAGED");
  }
  listed.delete(itemId);
  await getDeviceCheckInDismissals().add(itemDismissalKey(itemId));
}

/** Hide: remembered on this device only. */
export async function dismissCheckInItem(_organizationId: string, itemId: string): Promise<void> {
  listed.delete(itemId);
  await getDeviceCheckInDismissals().add(itemDismissalKey(itemId));
}
