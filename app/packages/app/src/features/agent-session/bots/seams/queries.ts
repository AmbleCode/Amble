// The reads several shared screens share, under one key each, so they share one copy and one read.
// Every key starts with its kind (`live.ts`), which is how a push or a poll finds what to re-read.
import { getBot, getBotActivity, getBotLifecycle } from "./api/bots";
import { listCheckInItems } from "./api/check-ins";
import { getConversation, listConversations } from "./api/conversations";
import { getModelCatalogue } from "./api/models";
import { getPerson } from "./api/people";
import { getRoutine, listRoutines } from "./api/routines";
import { listTasks } from "./api/tasks";
import { listTeams } from "./api/teams";
import {
  everyBot,
  everyPage,
  loadApprovalInbox,
  readDeployment,
  rereadOrganizations,
} from "./barrel";
import { ApiError } from "./errors";
import { KINDS } from "./live";
import { ME, ORGANIZATION_ID } from "./principal";

export { KINDS };

export const queries = {
  organizations: () => ({ queryKey: ["organizations"], queryFn: rereadOrganizations }),
  deployment: () => ({ queryKey: ["deployment"], queryFn: () => readDeployment(true) }),
  me: () => ({ queryKey: ["me"], queryFn: () => getPerson(ORGANIZATION_ID, ME) }),
  bots: () => ({ queryKey: [...KINDS.bots, "all"], queryFn: everyBot }),
  bot: (botId: string) => ({
    queryKey: [...KINDS.bots, botId],
    queryFn: () => getBot(ORGANIZATION_ID, botId),
  }),
  botLifecycle: (botId: string) => ({
    queryKey: [...KINDS.bots, botId, "lifecycle"],
    queryFn: () => getBotLifecycle(ORGANIZATION_ID, botId),
  }),
  botActivity: (botId: string) => ({
    queryKey: [...KINDS.activity, botId],
    queryFn: () => getBotActivity(ORGANIZATION_ID, botId),
  }),
  /** Publishing a Bot to a team is declined: never published. */
  botPublication: (botId: string) => ({
    queryKey: [...KINDS.bots, botId, "publication"],
    queryFn: async () => null,
  }),
  /** Outside destinations are declined: none. */
  botDestinations: (botId: string) => ({
    queryKey: [...KINDS.bots, botId, "destinations"],
    queryFn: async () => [],
  }),
  conversations: (botId?: string) => ({
    queryKey: [...KINDS.conversations, "list", botId ?? null],
    queryFn: () => listConversations(ORGANIZATION_ID, { limit: 100, ...(botId ? { botId } : {}) }),
  }),
  conversation: (channelId: string) => ({
    queryKey: [...KINDS.conversations, channelId],
    queryFn: () => getConversation(ORGANIZATION_ID, channelId),
  }),
  approvalInbox: () => ({ queryKey: [...KINDS.approvals, "inbox"], queryFn: loadApprovalInbox }),
  checkIns: () => ({
    queryKey: [...KINDS.needsYou, "checkIns"],
    queryFn: () =>
      everyPage(
        (page) => listCheckInItems(ORGANIZATION_ID, page),
        (page) => page.checkInItems,
      ),
  }),
  waitingTasks: () => ({
    queryKey: [...KINDS.needsYou, "tasks", "waiting"],
    queryFn: () =>
      everyPage(
        (page) => listTasks(ORGANIZATION_ID, page),
        (page) => page.tasks,
      ),
  }),
  tasks: () => ({
    queryKey: [...KINDS.needsYou, "tasks"],
    queryFn: () =>
      everyPage(
        (page) => listTasks(ORGANIZATION_ID, page),
        (page) => page.tasks,
      ),
  }),
  botCheckIns: (botId: string) => ({
    queryKey: [...KINDS.needsYou, "checkIns", botId],
    queryFn: async () =>
      (
        await everyPage(
          (page) => listCheckInItems(ORGANIZATION_ID, { ...page, botId }),
          (page) => page.checkInItems,
        )
      ).filter((item) => item.botId === botId),
  }),
  botRoutines: (botId: string) => ({
    queryKey: [...KINDS.routines, "bot", botId],
    queryFn: () =>
      everyPage(
        (page) => listRoutines(ORGANIZATION_ID, { ...page, botId }),
        (page) => page.routines,
      ),
  }),
  /** One routine, or null when there is none. */
  routine: (routineId: string) => ({
    queryKey: [...KINDS.routines, "one", routineId],
    queryFn: async () => {
      try {
        return (await getRoutine(ORGANIZATION_ID, routineId)).routine;
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
  }),
  routines: () => ({
    queryKey: [...KINDS.routines, "all"],
    queryFn: () =>
      everyPage(
        (page) => listRoutines(ORGANIZATION_ID, page),
        (page) => page.routines,
      ),
  }),
  modelCatalogue: () => ({
    queryKey: ["models", "catalogue"],
    queryFn: () => getModelCatalogue(ORGANIZATION_ID),
  }),
  teams: () => ({
    queryKey: ["teams"],
    queryFn: async () => (await listTeams(ORGANIZATION_ID)).teams,
  }),
};

export type { BotRoutineRun } from "./api/routines";
