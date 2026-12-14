import {
  authorizedSpaceIdsOf,
  botsMessageRowKey,
  botsMessageRowKeys,
  BOT_REMOVED_DOTS_LIMIT,
  BOT_KEPT_DOTS_LIMIT,
  BotsComputerBindingSchema,
  type BotsComputerBinding,
  type Dot,
  type DotsData,
  type Page,
  type DotChat,
  type BotsHostBinding,
  type BotsProject,
} from "./model";
import type {
  BotPage,
  BotPageReview,
  BotPagesRequest,
  BotPagesResult,
} from "@getpaseo/protocol/bot-pages";
import { classifyHostPage, reuseHostPageRevision } from "./page-sync";

/** Creates a project; with `spaceId` it also creates that new Space and links it. */
export function addBotsProject(data: DotsData, id: string, spaceId?: string): DotsData {
  if ((data.projects?.length ?? 0) >= 64 || data.projects?.some((project) => project.id === id))
    throw new Error("DOTS_DATA_INVALID");
  const withSpace = spaceId ? addProjectSpaceRow(data, spaceId, "New project") : data;
  return {
    ...withSpace,
    projects: [
      ...(data.projects ?? []),
      { id, name: "New project", spaceId: spaceId ?? null, dotIds: [] },
    ],
    selectedProjectId: id,
  };
}

function addProjectSpaceRow(data: DotsData, spaceId: string, name: string): DotsData {
  if (data.spaces.some((space) => space.id === spaceId)) throw new Error("DOTS_DATA_INVALID");
  return { ...data, spaces: [...data.spaces, { id: spaceId, name, description: "" }] };
}

/** Gives a project a new Space without changing the visible tab or selection. */
export function addProjectSpace(data: DotsData, projectId: string, spaceId: string): DotsData {
  const project = (data.projects ?? []).find((entry) => entry.id === projectId);
  if (!project) throw new Error("DOTS_DATA_INVALID");
  return editBotsProject(
    addProjectSpaceRow(data, spaceId, project.name.trim() || "New space"),
    projectId,
    {
      spaceId,
    },
  );
}

export function editBotsProject(
  data: DotsData,
  id: string,
  patch: Partial<Pick<BotsProject, "name" | "spaceId">>,
): DotsData {
  if (patch.spaceId && !data.spaces.some((space) => space.id === patch.spaceId))
    throw new Error("DOTS_DATA_INVALID");
  const updateProject = (project: BotsProject): BotsProject => {
    if (project.id !== id) return project;
    return { ...project, ...patch };
  };
  return {
    ...data,
    projects: (data.projects ?? []).map(updateProject),
  };
}

/** Grouping a bot never changes its approved Spaces, defaults, model or conversations. */
export function assignProjectBot(
  data: DotsData,
  projectId: string,
  dotId: string,
  assigned: boolean,
): DotsData {
  if (!data.dots.some((dot) => dot.id === dotId)) throw new Error("DOTS_DATA_INVALID");
  const updateProject = (project: BotsProject): BotsProject => {
    if (project.id !== projectId) return project;
    return {
      ...project,
      dotIds: assigned
        ? [...new Set([...project.dotIds, dotId])]
        : project.dotIds.filter((id) => id !== dotId),
    };
  };
  return {
    ...data,
    projects: (data.projects ?? []).map(updateProject),
  };
}

/** Project removal preserves every bot, task draft, Space and canonical conversation. */
export function removeBotsProject(data: DotsData, projectId: string): DotsData {
  return withoutMessageRows(
    {
      ...data,
      projects: (data.projects ?? []).filter((project) => project.id !== projectId),
      ...(data.selectedProjectId === projectId ? { selectedProjectId: null } : {}),
    },
    { kind: "project", id: projectId },
  );
}

/** Save the visible Messages order without granting host access or changing any row. */
export function setMessageOrder(data: DotsData, order: readonly string[]): DotsData {
  const known = botsMessageRowKeys(data);
  const seen = new Set<string>();
  const messageOrder = order.filter((key) => {
    if (seen.has(key) || !known.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { ...data, messageOrder: messageOrder.length ? messageOrder : undefined };
}

function withoutMessageRows(
  data: DotsData,
  removed: { kind: "bot" | "project"; id: string },
): DotsData {
  if (!data.messageOrder) return data;
  const key = botsMessageRowKey(removed.kind, removed.id);
  const messageOrder = data.messageOrder.filter((row) => row !== key);
  return { ...data, messageOrder: messageOrder.length ? messageOrder : undefined };
}

export function addDot(
  data: DotsData,
  id: string,
  initial?: Pick<Dot, "name" | "instructions"> &
    Partial<Pick<Dot, "computerBinding" | "mascot" | "spaceId" | "policy">>,
): DotsData {
  return {
    ...data,
    tab: "dots",
    selectedDotId: id,
    dots: [
      ...data.dots,
      {
        id,
        name: initial?.name ?? "",
        instructions: initial?.instructions ?? "",
        spaceId: initial?.spaceId ?? null,
        ...(initial?.spaceId ? { authorizedSpaceIds: [initial.spaceId] } : {}),
        ...(initial?.policy ? { policy: initial.policy } : {}),
        ...(initial?.computerBinding ? { computerBinding: initial.computerBinding } : {}),
        ...(initial?.mascot ? { mascot: initial.mascot } : {}),
      },
    ],
  };
}
export function addSpace(data: DotsData, id: string): DotsData {
  return {
    ...data,
    tab: "spaces",
    selectedSpaceId: id,
    selectedPageId: null,
    query: "",
    spaces: [...data.spaces, { id, name: "New space", description: "" }],
  };
}
export function addPage(
  data: DotsData,
  id: string,
  spaceId: string,
  parentId: string | null,
  now: number,
): DotsData {
  return {
    ...data,
    selectedPageId: id,
    query: "",
    pages: [
      ...data.pages,
      {
        id,
        spaceId,
        parentId,
        title: "Untitled page",
        content: "",
        updatedAt: now,
        revision: 1,
      },
    ],
  };
}
export function editPage(
  data: DotsData,
  id: string,
  patch: Partial<Pick<Page, "title" | "content" | "parentId">>,
  now: number,
): DotsData {
  return {
    ...data,
    pages: data.pages.map((page) =>
      page.id === id ? { ...page, ...patch, revision: page.revision + 1, updatedAt: now } : page,
    ),
  };
}
/** Delete one page; retain its children and their contents in the same Space. */
export function removePage(data: DotsData, id: string): DotsData {
  const removed = data.pages.find((page) => page.id === id);
  if (!removed) return data;
  return {
    ...data,
    selectedPageId: data.selectedPageId === id ? null : data.selectedPageId,
    pages: data.pages
      .filter((page) => page.id !== id)
      .map((page) =>
        page.parentId === id
          ? Object.assign({}, page, { parentId: removed.parentId, revision: page.revision + 1 })
          : page,
      ),
  };
}
export function removeDot(data: DotsData, id: string): DotsData {
  const removed = data.dots.find((dot) => dot.id === id);
  const tasks = { ...data.tasks };
  delete tasks[id];
  const taskSources = { ...data.taskSources };
  delete taskSources[id];
  return withoutMessageRows(
    {
      ...data,
      tasks,
      ...(data.taskSources ? { taskSources } : {}),
      selectedDotId: data.selectedDotId === id ? null : data.selectedDotId,
      dots: data.dots.filter((dot) => dot.id !== id),
      ...(removed
        ? {
            removedDots: [
              { dot: removed, removedAt: Date.now() },
              ...(data.removedDots ?? []).filter((entry) => entry.dot.id !== id),
            ].slice(0, BOT_REMOVED_DOTS_LIMIT),
          }
        : {}),
      ...(data.projects
        ? {
            projects: data.projects.map((project) => ({
              ...project,
              dotIds: project.dotIds.filter((dotId) => dotId !== id),
            })),
          }
        : {}),
    },
    { kind: "bot", id },
  );
}
/** Brings a removed bot back as it was, minus Spaces that no longer exist. */
export function restoreDot(data: DotsData, id: string): DotsData {
  const entry = data.removedDots?.find((candidate) => candidate.dot.id === id);
  if (!entry) return data;
  const removedDots = (data.removedDots ?? []).filter((candidate) => candidate.dot.id !== id);
  if (data.dots.some((dot) => dot.id === id)) return { ...data, removedDots };
  const spaces = new Set(data.spaces.map((space) => space.id));
  const { authorizedSpaceIds, spaceId, ...rest } = entry.dot;
  const kept = authorizedSpaceIds?.filter((spaceKey) => spaces.has(spaceKey));
  const restored = {
    ...rest,
    spaceId: spaceId && spaces.has(spaceId) && (!kept || kept.includes(spaceId)) ? spaceId : null,
    ...(kept ? { authorizedSpaceIds: kept } : {}),
  };
  const keptDotIds = [id, ...(data.keptDotIds ?? []).filter((other) => other !== id)];
  return {
    ...data,
    dots: [...data.dots, restored],
    removedDots,
    keptDotIds: keptDotIds.slice(0, BOT_KEPT_DOTS_LIMIT),
  };
}
export function removeEmptySpace(data: DotsData, id: string): DotsData {
  if (data.spaces.find((space) => space.id === id)?.hostBinding) return data;
  if (data.pages.some((page) => page.spaceId === id)) return data;
  return {
    ...data,
    spaces: data.spaces.filter((space) => space.id !== id),
    ...(data.projects
      ? {
          projects: data.projects.map((project) =>
            project.spaceId === id ? { ...project, spaceId: null } : project,
          ),
        }
      : {}),
    dots: data.dots.map((dot) => ({
      ...dot,
      ...(dot.spaceId === id ? { spaceId: null } : {}),
      ...(dot.authorizedSpaceIds
        ? { authorizedSpaceIds: dot.authorizedSpaceIds.filter((spaceId) => spaceId !== id) }
        : {}),
    })),
    selectedSpaceId: data.selectedSpaceId === id ? null : data.selectedSpaceId,
  };
}

/** Removing access also clears that default, without silently selecting a replacement. */
export function setBotSpaceAccess(
  data: DotsData,
  dotId: string,
  spaceId: string,
  enabled: boolean,
): DotsData {
  return {
    ...data,
    dots: data.dots.map((dot) => {
      if (dot.id !== dotId) return dot;
      const current = authorizedSpaceIdsOf(dot).filter((id) => id !== spaceId);
      return {
        ...dot,
        authorizedSpaceIds: enabled ? [...current, spaceId] : current,
        spaceId: !enabled && dot.spaceId === spaceId ? null : dot.spaceId,
      };
    }),
  };
}
/**
 * Moves where a Bot runs: its next chat starts on this computer. Existing chats stay where they
 * are, and nothing is granted or started. The model binding is kept; a model saved for another
 * computer shows as unavailable there until it is chosen again.
 */
export function moveBotToComputer(
  data: DotsData,
  dotId: string,
  serverId: string,
  at: number,
): DotsData {
  if (!data.dots.some((dot) => dot.id === dotId)) return data;
  return { ...data, runsOn: { ...data.runsOn, [dotId]: { serverId, at } } };
}
/** No Space/profile migration or host permission follows a specialist's explicit selection. */
export function setComputerBinding(
  data: DotsData,
  dotId: string,
  binding: BotsComputerBinding | null,
): DotsData {
  const selected = binding === null ? null : BotsComputerBindingSchema.parse(binding);
  return {
    ...data,
    dots: data.dots.map((dot) => (dot.id === dotId ? { ...dot, computerBinding: selected } : dot)),
  };
}

/** Materialize legacy scope before changing its independent default destination. */
export function setDefaultSpace(data: DotsData, dotId: string, spaceId: string | null): DotsData {
  return {
    ...data,
    dots: data.dots.map((dot) => {
      if (dot.id !== dotId) return dot;
      const authorizedSpaceIds = [...authorizedSpaceIdsOf(dot)];
      if (spaceId && !authorizedSpaceIds.includes(spaceId))
        throw new Error("DOTS_PAGE_SCOPE_DENIED");
      return { ...dot, spaceId, authorizedSpaceIds };
    }),
  };
}

/** Host revision and local edit revision are independent. Never discard a device draft on refresh. */
export function importHostPages(
  data: DotsData,
  spaceId: string,
  serverId: string,
  pages: readonly BotPage[],
) {
  const space = data.spaces.find((entry) => entry.id === spaceId);
  if (!space?.hostBinding || space.hostBinding.serverId !== serverId)
    throw new Error("DOTS_HOST_SCOPE_DENIED");
  const hostSpaceId = space.hostBinding.spaceId ?? space.id;
  const conflicts: string[] = [];
  const changed: string[] = [];
  if (new Set(pages.map((page) => page.id)).size !== pages.length)
    throw new Error("DOTS_HOST_RESPONSE_INVALID");
  let nextPages = data.pages;
  for (const remote of pages) {
    if (remote.spaceId !== hostSpaceId) throw new Error("DOTS_HOST_SCOPE_DENIED");
    const local = nextPages.find((entry) => entry.id === remote.id);
    const disposition = classifyHostPage(local, remote, { spaceId, serverId, hostSpaceId });
    if (disposition === "conflict") conflicts.push(remote.id);
    if (disposition !== "replace") continue;
    const sharedBase = {
      serverId,
      spaceId: hostSpaceId,
      revision: remote.revision,
      title: remote.title,
      content: remote.content,
      parentId: remote.parentId,
    };
    const page: Page = {
      id: remote.id,
      spaceId,
      parentId: remote.parentId,
      title: remote.title,
      content: remote.content,
      revision: (local?.revision ?? 0) + 1,
      updatedAt: remote.updatedAt,
      sharedBase,
      ...(remote.source ? { provenance: { serverId, ...remote.source } } : {}),
    };
    nextPages = local
      ? nextPages.map((entry) => (entry.id === page.id ? page : entry))
      : [...nextPages, page];
    changed.push(page.id);
  }
  const remoteIds = new Set(pages.map((page) => page.id));
  const missing = data.pages
    .filter(
      (page) =>
        page.spaceId === spaceId &&
        page.sharedBase?.serverId === serverId &&
        page.sharedBase.spaceId === hostSpaceId &&
        !remoteIds.has(page.id),
    )
    .map((page) => page.id);
  const pending = data.pages
    .filter((page) => page.spaceId === spaceId && (page.pendingShare || page.pendingDelete))
    .map((page) => page.id);
  return {
    data: nextPages === data.pages ? data : { ...data, pages: nextPages },
    conflicts,
    changed,
    missing,
    pending,
  };
}
/** A durable request snapshot is reused after a lost response, even if the device draft changed. */
export function stagePageShare(data: DotsData, pageId: string, requestId: string): DotsData {
  const page = data.pages.find((entry) => entry.id === pageId);
  const space = data.spaces.find((entry) => entry.id === page?.spaceId);
  if (!page || !space?.hostBinding) throw new Error("DOTS_HOST_SCOPE_DENIED");
  if (page.pendingShare) return data;
  if (page.parentId) {
    const parent = data.pages.find((entry) => entry.id === page.parentId);
    if (
      !parent?.sharedBase ||
      parent.sharedBase.serverId !== space.hostBinding.serverId ||
      parent.sharedBase.spaceId !== (space.hostBinding.spaceId ?? space.id)
    )
      throw new Error("DOTS_SHARE_PARENT_FIRST");
  }
  return {
    ...data,
    pages: data.pages.map((entry) =>
      entry.id === pageId
        ? {
            ...entry,
            pendingShare: {
              requestId,
              serverId: space.hostBinding!.serverId,
              spaceId: space.hostBinding!.spaceId ?? space.id,
              expectedRevision: page.sharedBase?.revision ?? null,
              title: page.title,
              content: page.content,
              parentId: page.parentId,
            },
          }
        : entry,
    ),
  };
}
export function botsPageShareRequest(page: Page): BotPagesRequest {
  if (!page.pendingShare) throw new Error("DOTS_SHARE_NOT_STAGED");
  const { serverId: _serverId, expectedRevision, ...snapshot } = page.pendingShare;
  return expectedRevision === null
    ? { ...snapshot, action: "create_page", pageId: page.id }
    : { ...snapshot, action: "edit_page", pageId: page.id, expectedRevision };
}
export function acknowledgePageShare(
  data: DotsData,
  pageId: string,
  requestId: string,
  remote: BotPage,
): DotsData {
  return {
    ...data,
    pages: data.pages.map((page) => {
      if (page.id !== pageId || page.pendingShare?.requestId !== requestId) return page;
      if (remote.id !== page.id || remote.spaceId !== page.pendingShare.spaceId)
        throw new Error("DOTS_HOST_SCOPE_DENIED");
      const { pendingShare, ...retained } = page;
      return {
        ...retained,
        sharedBase: {
          serverId: pendingShare.serverId,
          spaceId: remote.spaceId,
          revision: remote.revision,
          title: remote.title,
          content: remote.content,
          parentId: remote.parentId,
        },
      };
    }),
  };
}

export interface BotsPageActions {
  linkSpace(spaceId: string, serverId: string): Promise<void>;
  importHostSpaces(serverId: string): Promise<void>;
  sharePage(page: Page): Promise<void>;
  loadLatestPage(page: Page, expectedRemoteRevision?: number): Promise<void>;
  readLatestPage(page: Page): Promise<BotPage>;
  deleteHostPage(page: Page): Promise<void>;
  refreshSpace(spaceId: string): Promise<void>;
  reconcileSpace(spaceId: string, isCurrent?: () => boolean): Promise<BotsPageRefreshResult | null>;
  loadReviews(spaceId: string): Promise<readonly BotPageReview[]>;
  grantChatPages(chat: DotChat, dot: Dot, mode: "read" | "write"): Promise<void>;
  setSpaceAccess(dot: Dot, spaceId: string, enabled: boolean): Promise<void>;
  deleteSpecialist(dot: Dot): Promise<void>;
  exportConversation(chat: DotChat, spaceId: string): Promise<BotPageReview>;
  decideReview(
    binding: BotsHostBinding,
    review: BotPageReview,
    decision: "approve" | "decline",
  ): Promise<BotPageReview>;
}
export interface BotsPageRefreshResult {
  spaceId: string;
  serverId: string;
  hostSpaceId: string;
  changedPageIds: string[];
  conflictPageIds: string[];
  missingPageIds: string[];
  pendingPageIds: string[];
}
/** Data workflows use the selected host adapter; screens own only composition and feedback. */
export function createPageActions(ops: {
  getData(): DotsData;
  change(update: (data: DotsData) => DotsData): boolean;
  save(): Promise<void>;
  createId(): string;
  request(serverId: string, request: BotPagesRequest): Promise<BotPagesResult>;
  supports(serverId: string): boolean;
  isCurrent(): boolean;
  notify(message: string): void;
  /**
   * A real removal on the computer that owns this Bot: the host deletes its schedules and its Bots
   * document row. Absent on a host that cannot prove either, so deletion is refused rather than
   * reporting success with schedules left behind.
   */
  removeBot?(
    serverId: string,
    dotId: string,
  ): Promise<{ removed: boolean; deletedSchedules: number }>;
}): BotsPageActions {
  const linkedSpace = (spaceId: string) => {
    const space = ops.getData().spaces.find((item) => item.id === spaceId);
    if (!space?.hostBinding) throw new Error("DOTS_HOST_SCOPE_DENIED");
    return {
      space,
      binding: space.hostBinding,
      hostSpaceId: space.hostBinding.spaceId ?? space.id,
    };
  };
  const refreshing = new Map<string, number>();
  const reconcileSpace = async (
    spaceId: string,
    isCurrent = () => true,
  ): Promise<BotsPageRefreshResult | null> => {
    const { binding, hostSpaceId } = linkedSpace(spaceId);
    const token = (refreshing.get(spaceId) ?? 0) + 1;
    refreshing.set(spaceId, token);
    const bindingKey = JSON.stringify([binding.serverId, hostSpaceId, binding.workspaceId ?? null]);
    const current = () => {
      const space = ops.getData().spaces.find((item) => item.id === spaceId);
      if (
        !space?.hostBinding ||
        !ops.isCurrent() ||
        !isCurrent() ||
        refreshing.get(spaceId) !== token
      )
        return false;
      return (
        JSON.stringify([
          space.hostBinding.serverId,
          space.hostBinding.spaceId ?? space.id,
          space.hostBinding.workspaceId ?? null,
        ]) === bindingKey
      );
    };
    if (!current()) return null;
    const listed = await ops.request(binding.serverId, {
      action: "list_pages",
      spaceId: hostSpaceId,
    });
    if (!current()) return null;
    if (listed.type !== "pages") throw new Error("DOTS_HOST_RESPONSE_INVALID");
    const pages: BotPage[] = [];
    for (const metadata of listed.pages) {
      if (!current()) return null;
      const known = reuseHostPageRevision(
        ops.getData().pages.find((page) => page.id === metadata.id),
        metadata,
        { spaceId, serverId: binding.serverId, hostSpaceId },
      );
      if (known) {
        pages.push(known);
        continue;
      }
      let result: BotPagesResult;
      try {
        result = await ops.request(binding.serverId, {
          action: "read_page",
          spaceId: hostSpaceId,
          pageId: metadata.id,
        });
      } catch (error) {
        // A page may be deleted after listing. Only the host's exact not-found result
        // is deletion knowledge; connection/denial/error outcomes keep the last-known state.
        if (error instanceof Error && error.message === "BOT_PAGES_NOT_FOUND") continue;
        throw error;
      }
      if (!current()) return null;
      if (result.type !== "page") throw new Error("DOTS_HOST_RESPONSE_INVALID");
      pages.push(result.page);
    }
    if (!current()) return null;
    const merged = importHostPages(ops.getData(), spaceId, binding.serverId, pages);
    if (merged.data !== ops.getData()) {
      if (!ops.change(() => merged.data)) throw new Error("DOTS_IMPORT_FAILED");
      await ops.save();
    }
    if (!current()) return null;
    return {
      spaceId,
      serverId: binding.serverId,
      hostSpaceId,
      changedPageIds: merged.changed,
      conflictPageIds: merged.conflicts,
      missingPageIds: merged.missing,
      pendingPageIds: merged.pending,
    };
  };
  const refreshSpace = async (spaceId: string) => {
    const result = await reconcileSpace(spaceId);
    if (result?.conflictPageIds.length)
      ops.notify(
        `${result.conflictPageIds.length} computer pages conflict with device drafts. Local edits were retained. Download a backup and review before sharing. DOTS_PAGE_CONFLICT`,
      );
  };
  return {
    linkSpace: async (spaceId, serverId) => {
      const space = ops.getData().spaces.find((item) => item.id === spaceId);
      if (!space || space.hostBinding) throw new Error("DOTS_HOST_SCOPE_DENIED");
      await ops.save();
      await ops.request(serverId, {
        action: "link_space",
        spaceId,
        name: space.name,
        description: space.description,
      });
      if (
        !ops.change((data) => ({
          ...data,
          spaces: data.spaces.map((entry) =>
            entry.id === spaceId && !entry.hostBinding
              ? { ...entry, hostBinding: { serverId, spaceId } }
              : entry,
          ),
        }))
      )
        throw new Error("DOTS_EDIT_INVALID");
      await ops.save();
    },
    importHostSpaces: async (serverId) => {
      const result = await ops.request(serverId, { action: "list_spaces" });
      if (result.type !== "spaces") throw new Error("DOTS_HOST_RESPONSE_INVALID");
      let conflicts = 0;
      if (
        !ops.change((data) => {
          const spaces = [...data.spaces];
          for (const remote of result.spaces) {
            const existing = spaces.find((space) => space.id === remote.id);
            if (existing) {
              if (existing.hostBinding?.serverId !== serverId) conflicts++;
              continue;
            }
            spaces.push({ ...remote, hostBinding: { serverId, spaceId: remote.id } });
          }
          return { ...data, spaces };
        })
      )
        throw new Error("DOTS_IMPORT_FAILED");
      await ops.save();
      if (conflicts)
        ops.notify(
          `${conflicts} computer Spaces conflict with existing device IDs and were not linked. Existing notes were retained. DOTS_SPACE_CONFLICT`,
        );
    },
    sharePage: async (page) => {
      if (!ops.change((data) => stagePageShare(data, page.id, ops.createId())))
        throw new Error("DOTS_SHARE_FAILED");
      await ops.save();
      const staged = ops.getData().pages.find((entry) => entry.id === page.id);
      if (!staged?.pendingShare) throw new Error("DOTS_SHARE_NOT_STAGED");
      const pending = staged.pendingShare;
      await ops.request(pending.serverId, botsPageShareRequest(staged));
      const result = await ops.request(pending.serverId, {
        action: "read_page",
        spaceId: pending.spaceId,
        pageId: page.id,
      });
      if (result.type !== "page") throw new Error("DOTS_HOST_RESPONSE_INVALID");
      if (
        !ops.change((data) => acknowledgePageShare(data, page.id, pending.requestId, result.page))
      )
        throw new Error("DOTS_EDIT_INVALID");
      await ops.save();
    },
    readLatestPage: async (page) => {
      const { binding, hostSpaceId } = linkedSpace(page.spaceId);
      const result = await ops.request(binding.serverId, {
        action: "read_page",
        spaceId: hostSpaceId,
        pageId: page.id,
      });
      const current = linkedSpace(page.spaceId);
      if (
        !ops.isCurrent() ||
        current.binding.serverId !== binding.serverId ||
        current.hostSpaceId !== hostSpaceId ||
        (current.binding.workspaceId ?? null) !== (binding.workspaceId ?? null) ||
        result.type !== "page" ||
        result.page.id !== page.id ||
        result.page.spaceId !== hostSpaceId
      )
        throw new Error("DOTS_HOST_SCOPE_CHANGED");
      return result.page;
    },
    loadLatestPage: async (page, expectedRemoteRevision) => {
      const { binding, hostSpaceId } = linkedSpace(page.spaceId);
      const assertReviewedScope = () => {
        const current = linkedSpace(page.spaceId);
        if (
          !ops.isCurrent() ||
          current.binding.serverId !== binding.serverId ||
          current.hostSpaceId !== hostSpaceId ||
          (current.binding.workspaceId ?? null) !== (binding.workspaceId ?? null)
        )
          throw new Error("DOTS_HOST_SCOPE_CHANGED");
        if (
          JSON.stringify(ops.getData().pages.find((entry) => entry.id === page.id)) !==
          JSON.stringify(page)
        )
          throw new Error("DOTS_PAGE_CHANGED");
        for (const host of [page.sharedBase, page.pendingShare])
          if (host && (host.serverId !== binding.serverId || host.spaceId !== hostSpaceId))
            throw new Error("DOTS_HOST_SCOPE_CHANGED");
      };
      assertReviewedScope();
      await ops.save();
      assertReviewedScope();
      const result = await ops.request(binding.serverId, {
        action: "read_page",
        spaceId: hostSpaceId,
        pageId: page.id,
      });
      if (result.type !== "page") throw new Error("DOTS_HOST_RESPONSE_INVALID");
      assertReviewedScope();
      const remote = result.page;
      const current = linkedSpace(page.spaceId);
      if (
        !ops.isCurrent() ||
        current.binding.serverId !== binding.serverId ||
        current.hostSpaceId !== hostSpaceId ||
        (current.binding.workspaceId ?? null) !== (binding.workspaceId ?? null) ||
        remote.id !== page.id ||
        remote.spaceId !== hostSpaceId
      )
        throw new Error("DOTS_HOST_SCOPE_CHANGED");
      if (expectedRemoteRevision !== undefined && remote.revision !== expectedRemoteRevision)
        throw new Error("DOTS_PAGE_REVIEW_CHANGED");
      if (
        !ops.change((data) => ({
          ...data,
          pages: data.pages.map((entry) =>
            entry.id === page.id
              ? {
                  id: entry.id,
                  spaceId: entry.spaceId,
                  parentId: remote.parentId,
                  title: remote.title,
                  content: remote.content,
                  revision: entry.revision + 1,
                  updatedAt: remote.updatedAt,
                  sharedBase: {
                    serverId: binding.serverId,
                    spaceId: hostSpaceId,
                    revision: remote.revision,
                    title: remote.title,
                    content: remote.content,
                    parentId: remote.parentId,
                  },
                  ...(remote.source
                    ? { provenance: { serverId: binding.serverId, ...remote.source } }
                    : {}),
                }
              : entry,
          ),
        }))
      )
        throw new Error("DOTS_EDIT_INVALID");
      await ops.save();
    },
    deleteHostPage: async (page) => {
      if (!page.sharedBase || page.pendingShare) throw new Error("DOTS_HOST_SCOPE_DENIED");
      if (
        !ops.change((data) => ({
          ...data,
          pages: data.pages.map((entry) =>
            entry.id === page.id
              ? {
                  ...entry,
                  pendingDelete: entry.pendingDelete ?? {
                    serverId: page.sharedBase!.serverId,
                    spaceId: page.sharedBase!.spaceId,
                    expectedRevision: page.sharedBase!.revision,
                    requestId: ops.createId(),
                  },
                }
              : entry,
          ),
        }))
      )
        throw new Error("DOTS_EDIT_INVALID");
      await ops.save();
      const pending = ops.getData().pages.find((entry) => entry.id === page.id)?.pendingDelete;
      if (!pending) throw new Error("DOTS_HOST_SCOPE_DENIED");
      const { serverId, ...request } = pending;
      const result = await ops.request(serverId, {
        ...request,
        action: "delete_page",
        pageId: page.id,
      });
      if (result.type !== "receipt" || !result.receipt.deleted)
        throw new Error("DOTS_HOST_RESPONSE_INVALID");
      let retainedNewerDraft = false;
      if (
        !ops.change((data) => {
          const current = data.pages.find((entry) => entry.id === page.id);
          if (current && current.revision !== page.revision) {
            retainedNewerDraft = true;
            const {
              sharedBase: _base,
              pendingDelete: _delete,
              pendingShare: _share,
              ...draft
            } = current;
            const id = ops.createId();
            return {
              ...removePage(data, page.id),
              pages: [
                ...removePage(data, page.id).pages,
                { ...draft, id, revision: 1, updatedAt: Date.now() },
              ],
              selectedPageId: id,
            };
          }
          return removePage(data, page.id);
        })
      )
        throw new Error("DOTS_EDIT_INVALID");
      await ops.save();
      if (retainedNewerDraft)
        ops.notify(
          "Computer page deleted. Newer device edits were retained as a new device-only page.",
        );
    },
    refreshSpace,
    reconcileSpace,
    loadReviews: async (spaceId) => {
      const { binding, hostSpaceId } = linkedSpace(spaceId);
      const result = await ops.request(binding.serverId, {
        action: "list_reviews",
        spaceId: hostSpaceId,
      });
      if (result.type !== "reviews") throw new Error("DOTS_HOST_RESPONSE_INVALID");
      return result.reviews;
    },
    grantChatPages: async (chat, dot, mode) => {
      if (!chat.agentId || !chat.serverId) throw new Error("DOTS_CHAT_UNRESOLVED");
      const data = ops.getData();
      const spaces = data.spaces.filter(
        (space) =>
          authorizedSpaceIdsOf(dot).includes(space.id) &&
          space.hostBinding?.serverId === chat.serverId,
      );
      if (!spaces.length) throw new Error("DOTS_HOST_SCOPE_DENIED");
      const result = await ops.request(chat.serverId, { action: "list_bindings" });
      if (result.type !== "bindings") throw new Error("DOTS_HOST_RESPONSE_INVALID");
      const current = result.bindings.find((binding) => binding.agentId === chat.agentId);
      const defaultSpace = spaces.find((space) => space.id === dot.spaceId);
      await ops.request(chat.serverId, {
        action: "bind_agent",
        agentId: chat.agentId,
        dotId: dot.id,
        spaceIds: spaces.map((space) => space.hostBinding!.spaceId ?? space.id),
        defaultSpaceId: defaultSpace
          ? (defaultSpace.hostBinding!.spaceId ?? defaultSpace.id)
          : null,
        mode,
        expectedRevision: current?.revision ?? 0,
      });
    },
    setSpaceAccess: async (dot, spaceId, enabled) => {
      const original = ops.getData();
      if (!enabled) {
        const servers = [
          // Only the computer that holds this Space can hold a grant to it.
          ...new Set(
            original.spaces
              .filter((space) => space.id === spaceId && space.hostBinding)
              .map((space) => space.hostBinding!.serverId),
          ),
        ];
        for (const serverId of servers) {
          const result = await ops.request(serverId, { action: "list_bindings" });
          if (result.type !== "bindings") throw new Error("DOTS_HOST_RESPONSE_INVALID");
          const allowed = new Set(
            original.spaces
              .filter(
                (space) =>
                  space.id !== spaceId &&
                  authorizedSpaceIdsOf(dot).includes(space.id) &&
                  space.hostBinding?.serverId === serverId,
              )
              .map((space) => space.hostBinding!.spaceId ?? space.id),
          );
          for (const grant of result.bindings.filter((entry) => entry.dotId === dot.id))
            await ops.request(serverId, {
              action: "bind_agent",
              agentId: grant.agentId,
              dotId: dot.id,
              spaceIds: grant.spaceIds.filter((id) => allowed.has(id)),
              defaultSpaceId:
                grant.defaultSpaceId && allowed.has(grant.defaultSpaceId)
                  ? grant.defaultSpaceId
                  : null,
              mode: grant.mode,
              expectedRevision: grant.revision,
            });
        }
      }
      if (!ops.change((data) => setBotSpaceAccess(data, dot.id, spaceId, enabled)))
        throw new Error("DOTS_EDIT_INVALID");
      await ops.save();
    },
    deleteSpecialist: async (dot) => {
      const data = ops.getData();
      const chatServers = new Set(
        data.chats.flatMap((chat) =>
          chat.dotId === dot.id && chat.serverId ? [chat.serverId] : [],
        ),
      );
      // Only this Bot's computers: another Bot's Space on a switched-off one must not block it.
      const spaceServers = new Set(
        data.spaces.flatMap((space) =>
          space.hostBinding && authorizedSpaceIdsOf(dot).includes(space.id)
            ? [space.hostBinding.serverId]
            : [],
        ),
      );
      const servers = [...new Set([...spaceServers, ...chatServers])];
      for (const serverId of servers) {
        if (!ops.supports(serverId)) {
          if (spaceServers.has(serverId)) throw new Error("DOTS_HOST_UNAVAILABLE");
          continue;
        }
        const result = await ops.request(serverId, { action: "list_bindings" });
        if (result.type !== "bindings") throw new Error("DOTS_HOST_RESPONSE_INVALID");
        for (const grant of result.bindings.filter((entry) => entry.dotId === dot.id))
          await ops.request(serverId, {
            action: "bind_agent",
            agentId: grant.agentId,
            dotId: dot.id,
            spaceIds: [],
            defaultSpaceId: null,
            mode: grant.mode,
            expectedRevision: grant.revision,
          });
      }
      // A real removal deletes the Bot's schedules on every computer that can own its canonical
      // agent. An unreachable one aborts before the local row goes, so a success never leaves
      // schedules behind. A row already absent there deletes nothing (leftover history stays).
      const scheduleServers = new Set(
        [
          ...servers,
          dot.computerBinding?.serverId,
          dot.modelBinding?.serverId,
          dot.profileBinding?.serverId,
        ].filter((serverId): serverId is string => !!serverId),
      );
      if (ops.removeBot) {
        for (const serverId of scheduleServers) {
          if (!ops.supports(serverId)) throw new Error("DOTS_HOST_UNAVAILABLE");
          await ops.removeBot(serverId, dot.id);
        }
      }
      if (!ops.change((current) => removeDot(current, dot.id)))
        throw new Error("DOTS_EDIT_INVALID");
      await ops.save();
    },
    exportConversation: async (chat, spaceId) => {
      const { binding, hostSpaceId } = linkedSpace(spaceId);
      if (!chat.agentId || chat.serverId !== binding.serverId)
        throw new Error("DOTS_HOST_SCOPE_DENIED");
      const result = await ops.request(binding.serverId, {
        action: "export_conversation",
        requestId: ops.createId(),
        agentId: chat.agentId,
        spaceId: hostSpaceId,
        title: chat.title || "Conversation",
        parentId: null,
      });
      if (result.type !== "review") throw new Error("DOTS_HOST_RESPONSE_INVALID");
      return result.review;
    },
    decideReview: async (binding, review, decision) => {
      const result = await ops.request(binding.serverId, {
        action: "decide_review",
        reviewId: review.id,
        expectedDigest: review.digest,
        decision,
      });
      if (result.type !== "review") throw new Error("DOTS_HOST_RESPONSE_INVALID");
      return result.review;
    },
  };
}
