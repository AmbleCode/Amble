// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async () => null,
    setItem: async () => {},
    removeItem: async () => {},
  },
}));

import type { ProjectDescriptor, WorkspaceDescriptor } from "@/stores/session-store";
import { buildWorkspaceStructure } from "@/projects/workspace-structure";
import { composeWorkspaceStructure } from "@/stores/session-store-hooks/selectors";
import { computeSidebarOrderUpdates } from "@/hooks/sidebar-workspaces-view-model";
import { hasVisibleOrderChanged, mergeWithRemainder } from "@/utils/sidebar-reorder";
import { useSidebarOrderStore } from "@/stores/sidebar-order-store";
import { migrateSidebarViewState, useSidebarViewStore } from "@/stores/sidebar-view-store";
import {
  applySidebarPreferences,
  readSidebarPreferences,
} from "@/features/account-billing/account-list-sync/sidebar-sync/model";
import { enLocalized } from "@/features/navigation/i18n-overlay/locales/en";
import { esLocalized } from "@/features/navigation/i18n-overlay/locales/es";
import { frLocalized } from "@/features/navigation/i18n-overlay/locales/fr";
import { jaLocalized } from "@/features/navigation/i18n-overlay/locales/ja";
import { koLocalized } from "@/features/navigation/i18n-overlay/locales/ko";
import { ptBRLocalized } from "@/features/navigation/i18n-overlay/locales/pt-BR";
import { ruLocalized } from "@/features/navigation/i18n-overlay/locales/ru";
import { zhCNLocalized } from "@/features/navigation/i18n-overlay/locales/zh-CN";
import { arLocalized } from "@/features/navigation/i18n-overlay/locales/ar";
import { ukLocalized } from "@/features/navigation/i18n-overlay/locales/uk";
import { resolveSidebarGroupVisibility } from "@/components/sidebar/sidebar-group-visibility";
import { buildSidebarProjection } from "@/components/sidebar/workspaces/internal/projection";
import type {
  ProjectionInput,
  SidebarSection,
} from "@/components/sidebar/workspaces/internal/types";
import type {
  SidebarProjectEntry,
  SidebarWorkspaceEntry,
  SidebarWorkspacePlacement,
} from "@/hooks/use-sidebar-workspaces-list";
import { i18n } from "@/i18n/i18next";

const project: ProjectDescriptor = {
  projectId: "p",
  projectKey: "p",
  projectDisplayName: "P",
  projectCustomName: null,
  projectRootPath: "/p",
  projectKind: "git",
};

function descriptor(
  id: string,
  createdAt: string | null,
  lastUserMessageAt: string | null,
): WorkspaceDescriptor {
  return {
    id,
    projectId: "p",
    projectDisplayName: "P",
    projectCustomName: null,
    projectRootPath: "/p",
    workspaceDirectory: "/p",
    projectKind: "git",
    workspaceKind: "worktree",
    name: id,
    status: "done",
    statusEnteredAt: null,
    archivingAt: null,
    diffStat: null,
    scripts: [],
    createdAt: createdAt ? new Date(createdAt) : null,
    lastUserMessageAt: lastUserMessageAt ? new Date(lastUserMessageAt) : null,
  };
}

function keysFor(
  sort: "manual" | "created" | "lastPrompt" | undefined,
  workspaces: WorkspaceDescriptor[],
) {
  return buildWorkspaceStructure({
    sessions: [{ serverId: "h", projects: [project], workspaces }],
    workspaceSort: sort,
  }).projects[0].workspaceKeys;
}

// a: oldest, prompted most recently. b: middle, never prompted. c: newest, prompted long ago.
const A = descriptor("a", "2026-01-01", "2026-06-01");
const B = descriptor("b", "2026-02-01", null);
const C = descriptor("c", "2026-03-01", "2026-01-15");

describe("Sort menu: each choice orders rows differently", () => {
  it("Created is newest first", () => {
    expect(keysFor("created", [A, B, C])).toEqual(["h:c", "h:b", "h:a"]);
  });

  it("Last prompt is most recently prompted first, falling back to created time", () => {
    // b has no prompt, so it is ranked by its creation date (2026-02-01).
    expect(keysFor("lastPrompt", [A, B, C])).toEqual(["h:a", "h:b", "h:c"]);
  });

  it("Created and Last prompt give different orders for the same workspaces", () => {
    expect(keysFor("created", [A, B, C])).not.toEqual(keysFor("lastPrompt", [A, B, C]));
  });

  it("does not depend on the order the host lists workspaces in", () => {
    for (const sort of ["created", "lastPrompt", "manual"] as const) {
      expect(keysFor(sort, [C, A, B])).toEqual(keysFor(sort, [A, B, C]));
    }
  });

  it("Manual starts from newest first, then the saved order takes over", () => {
    const base = keysFor("manual", [A, B, C]);
    expect(base).toEqual(["h:c", "h:b", "h:a"]);
    const { projects } = buildWorkspaceStructure({
      sessions: [{ serverId: "h", projects: [project], workspaces: [A, B, C] }],
      workspaceSort: "manual",
    });
    const composed = composeWorkspaceStructure({
      structure: { projects, unownedWorkspaceKeys: [] },
      projectOrder: [projects[0].viewKey],
      workspaceOrderByProject: { [projects[0].viewKey]: ["h:a", "h:c", "h:b"] },
    });
    expect(composed.projects[0].workspaceKeys).toEqual(["h:a", "h:c", "h:b"]);
  });

  it("without Manual the saved drag order is ignored", () => {
    const { projects } = buildWorkspaceStructure({
      sessions: [{ serverId: "h", projects: [project], workspaces: [A, B, C] }],
      workspaceSort: "created",
    });
    const composed = composeWorkspaceStructure({
      structure: { projects, unownedWorkspaceKeys: [] },
      projectOrder: [projects[0].viewKey],
    });
    expect(composed.projects[0].workspaceKeys).toEqual(["h:c", "h:b", "h:a"]);
  });
});

describe("Manual sort: dragging is remembered", () => {
  beforeEach(() => {
    useSidebarOrderStore.setState({ workspaceOrderByProject: {}, projectOrder: [] });
  });

  it("saves a drag, keeps rows hidden by a filter, and survives a reload", () => {
    const store = useSidebarOrderStore.getState();
    store.setWorkspaceOrder("p", ["h:a", "h:b", "h:c", "h:hidden"]);
    // The person drags c to the top while "hidden" is filtered out of view.
    const reordered = ["h:c", "h:a", "h:b"];
    expect(
      hasVisibleOrderChanged({
        currentOrder: store.getWorkspaceOrder("p"),
        reorderedVisibleKeys: reordered,
      }),
    ).toBe(true);
    store.setWorkspaceOrder(
      "p",
      mergeWithRemainder({
        currentOrder: store.getWorkspaceOrder("p"),
        reorderedVisibleKeys: reordered,
      }),
    );
    expect(useSidebarOrderStore.getState().getWorkspaceOrder("p")).toEqual([
      "h:c",
      "h:a",
      "h:b",
      "h:hidden",
    ]);
    // What is written to storage is exactly what is read back after a reload.
    const persisted = useSidebarOrderStore.persist
      .getOptions()
      .partialize?.(useSidebarOrderStore.getState());
    expect(persisted?.workspaceOrderByProject).toEqual({
      p: ["h:c", "h:a", "h:b", "h:hidden"],
    });
  });

  it("dropping a row where it already was changes nothing", () => {
    expect(
      hasVisibleOrderChanged({
        currentOrder: ["h:a", "h:b", "h:c"],
        reorderedVisibleKeys: ["h:a", "h:b", "h:c"],
      }),
    ).toBe(false);
  });

  it("a workspace that arrives later is added at the top and nothing else moves", () => {
    useSidebarOrderStore.getState().setWorkspaceOrder("p", ["h:a", "h:b"]);
    const entry = (key: string) => ({ workspaceKey: key }) as SidebarWorkspacePlacement;
    const updates = computeSidebarOrderUpdates({
      projects: [
        {
          viewKey: "p",
          projectName: "P",
          projectKind: "git",
          iconWorkingDir: "/p",
          hosts: [],
          workspaces: [entry("h:new"), entry("h:a"), entry("h:b")],
        },
      ],
      persistedProjectOrder: ["p"],
      getWorkspaceOrder: useSidebarOrderStore.getState().getWorkspaceOrder,
    });
    expect(updates.workspaceOrders).toEqual([
      { projectViewKey: "p", order: ["h:new", "h:a", "h:b"] },
    ]);
  });
});

describe("Preferences in the view menu persist and sync", () => {
  beforeEach(() => {
    useSidebarViewStore.setState({
      groupMode: "project",
      workspaceSort: "created",
      showBackground: false,
      hostFilters: [],
      projectFilters: [],
      labelFilter: { labels: [] },
      projectLabelGrouping: {},
    });
  });

  const persist = () =>
    useSidebarViewStore.persist.getOptions().partialize?.(useSidebarViewStore.getState());

  it.each(["project", "status", "label", "none"] as const)(
    "Grouping %s is written to storage and read back",
    (mode) => {
      useSidebarViewStore.getState().setGroupMode(mode);
      expect(migrateSidebarViewState(persist())).toMatchObject({ groupMode: mode });
    },
  );

  it.each(["manual", "label", "created", "lastPrompt"] as const)(
    "Sort %s is written to storage and read back",
    (sort) => {
      useSidebarViewStore.getState().setWorkspaceSort(sort);
      expect(migrateSidebarViewState(persist())).toMatchObject({ workspaceSort: sort });
    },
  );

  it("Show background, host and project filters are written to storage and read back", () => {
    const store = useSidebarViewStore.getState();
    store.toggleBackground();
    store.toggleHostFilter("host-a");
    store.toggleProjectFilter("project-a");
    expect(migrateSidebarViewState(persist())).toMatchObject({
      showBackground: true,
      hostFilters: ["host-a"],
      projectFilters: ["project-a"],
    });
    store.toggleBackground();
    expect(migrateSidebarViewState(persist())).toMatchObject({ showBackground: false });
  });

  it("the empty-list Clear also reveals hidden background workspaces", () => {
    useSidebarViewStore.setState({
      showBackground: false,
      projectFilters: ["project-a"],
      labelFilter: { labels: ["urgent"] },
      hostFilters: ["host-a"],
    });
    useSidebarViewStore.getState().clearHidingFilters();
    expect(useSidebarViewStore.getState()).toMatchObject({
      showBackground: true,
      projectFilters: [],
      labelFilter: { labels: [] },
      // The host filter is not one of the facets the card names, so it stays.
      hostFilters: ["host-a"],
    });
  });

  it("every option is carried to the account's other devices", () => {
    useSidebarViewStore.setState({
      groupMode: "status",
      workspaceSort: "lastPrompt",
      showBackground: true,
      hostFilters: ["host-a"],
      projectFilters: ["project-a"],
    });
    const entries = Object.fromEntries(
      Object.entries(readSidebarPreferences()).map(([key, value]) => [
        key,
        { value, clock: 1, sourceId: "remote" },
      ]),
    );
    useSidebarViewStore.setState({
      groupMode: "none",
      workspaceSort: "manual",
      showBackground: false,
      hostFilters: [],
      projectFilters: [],
    });
    applySidebarPreferences(entries);
    expect(useSidebarViewStore.getState()).toMatchObject({
      groupMode: "status",
      workspaceSort: "lastPrompt",
      showBackground: true,
      hostFilters: ["host-a"],
      projectFilters: ["project-a"],
    });
  });
});

function makeWorkspace(
  id: string,
  labels: string[],
  status: SidebarWorkspaceEntry["statusBucket"],
) {
  const placement: SidebarWorkspacePlacement = {
    workspaceKey: `srv:${id}`,
    serverId: "srv",
    workspaceId: id,
    projectViewKey: "project",
    projectName: "Project",
    projectKind: "git",
    workspaceKind: "worktree",
    name: id,
  };
  const entry: SidebarWorkspaceEntry = {
    ...placement,
    workspaceDirectory: "",
    workspaceDirectoryLabel: "",
    title: null,
    currentBranch: null,
    statusBucket: status,
    statusEnteredAt: null,
    waitingOn: 0,
    heartbeatCount: 0,
    createdAt: null,
    lastUserMessageAt: null,
    archivingAt: null,
    diffStat: null,
    prHint: null,
    archiveHasUncommittedChanges: null,
    archiveUnpushedCommitCount: null,
    scripts: [],
    hasRunningScripts: false,
    labels,
  };
  return { placement, entry };
}

describe("Grouping and Sort together", () => {
  const rows = [
    makeWorkspace("m", [], "done"),
    makeWorkspace("z", ["Zed"], "running"),
    makeWorkspace("a", ["Alpha"], "needs_input"),
  ];
  const projectEntry: SidebarProjectEntry = {
    viewKey: "project",
    projectName: "Project",
    projectKind: "git",
    iconWorkingDir: "/p",
    hosts: [],
    workspaces: rows.map((row) => row.placement),
  };
  const base: Omit<ProjectionInput, "groupMode" | "workspaceSort"> = {
    projects: [projectEntry],
    unownedWorkspaces: [],
    pinnedKeys: { pinnedWorkspaceKeys: [], pinnedAtByKey: {} },
    pinnedWorkspaceOrder: [],
    workspaceEntriesByKey: new Map(rows.map((row) => [row.entry.workspaceKey, row.entry])),
    projectNamesByViewKey: new Map([["project", "Project"]]),
    workspaceSortSupported: true,
    pinnedCollapsed: false,
    workspacesCollapsed: false,
    collapsedProjectKeys: new Set<string>(),
    collapsedWorkspaceGroupKeys: new Set<string>(),
    t: i18n.t,
    expanded: new Set(),
    badges: new Map(),
    icons: new Map(),
    pinning: new Set(["srv"]),
    allServerIds: ["srv"],
    connected: new Set(["srv"]),
    capabilities: new Map([["srv", { workspaceMultiplicity: true, projectlessWorkspaces: true }]]),
    hasActiveFilter: false,
    sidebarFilterEmpty: false,
    isInitialLoad: false,
  };

  function listedIds(input: Pick<ProjectionInput, "groupMode" | "workspaceSort">) {
    const ids: string[] = [];
    const visit = (section: SidebarSection) => {
      const resolved = resolveSidebarGroupVisibility(section.rows, null);
      const listed = resolved.leading ? [resolved.leading, ...resolved.items] : resolved.items;
      ids.push(...listed.map((row) => row.key.slice(row.key.indexOf(":") + 1)));
      for (const block of section.body) {
        if (block.kind === "sections") block.items.forEach(visit);
      }
    };
    buildSidebarProjection({ ...base, ...input }).sections.forEach(visit);
    return ids;
  }

  it.each(["manual", "created", "lastPrompt"] as const)(
    "Project grouping with %s keeps the order it was handed",
    (workspaceSort) => {
      expect(listedIds({ groupMode: "project", workspaceSort })).toEqual(["m", "z", "a"]);
    },
  );

  it("Project grouping with Label sort orders by label, unlabelled last", () => {
    expect(listedIds({ groupMode: "project", workspaceSort: "label" })).toEqual(["a", "z", "m"]);
  });

  it("Label sort reads as Created outside Project grouping", () => {
    expect(listedIds({ groupMode: "none", workspaceSort: "label" })).toEqual(
      listedIds({ groupMode: "none", workspaceSort: "created" }),
    );
  });

  it("every grouping mode lists every workspace exactly once", () => {
    for (const groupMode of ["project", "status", "label", "none"] as const) {
      expect(listedIds({ groupMode, workspaceSort: "created" }).sort()).toEqual(["a", "m", "z"]);
    }
  });
});

describe("Every menu string exists in every language", () => {
  const locales = {
    en: enLocalized,
    ar: arLocalized,
    es: esLocalized,
    fr: frLocalized,
    ja: jaLocalized,
    ko: koLocalized,
    "pt-BR": ptBRLocalized,
    ru: ruLocalized,
    "zh-CN": zhCNLocalized,
    uk: ukLocalized,
  } as Record<string, unknown>;
  const keys = [
    "showBackground",
    "sort.label",
    "sort.manual",
    "sort.byLabel",
    "sort.created",
    "sort.lastPrompt",
    "sort.updateHost",
    "grouping.label",
    "grouping.project",
    "grouping.status",
    "grouping.byLabel",
    "grouping.none",
    "titleSource.label",
    "titleSource.title",
    "titleSource.branch",
    "show.label",
    "hostFilter.label",
    "hostFilter.all",
    "projectFilter.label",
    "projectFilter.all",
  ];
  function read(resource: unknown, path: string): unknown {
    return path
      .split(".")
      .reduce<unknown>(
        (node, part) =>
          node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined,
        resource,
      );
  }
  it.each(Object.keys(locales))("%s", (locale) => {
    const missing = keys.filter((key) => {
      const value = read(locales[locale], `sidebar.display.${key}`);
      return typeof value !== "string" || value.trim() === "";
    });
    expect(missing).toEqual([]);
  });
});
