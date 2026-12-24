import { describe, expect, test } from "vitest";
import type {
  SidebarProjectEntry,
  SidebarWorkspaceEntry,
  SidebarWorkspacePlacement,
} from "@/hooks/use-sidebar-workspaces-list";
import {
  LIBRARY_RECENT_WINDOW_MS,
  buildLibraryProjects,
  filterLibraryProjects,
  latestProjectWork,
  libraryProjectAttentionKey,
  libraryProjectPrimaryAction,
  libraryProjectRowStatusKey,
  libraryProjectStatusLabelKey,
  orderLibraryProjects,
  pickProjectWorkspace,
  resolveLibraryHostFilters,
  resolveLibraryProjectOpenTarget,
  scopeLibraryProjects,
  botsOnlyWorkspaceKeys,
  withoutBotsWorkspaces,
} from "./model";

const NOW = new Date("2026-09-20T12:00:00.000Z").getTime();

function placement(overrides: Partial<SidebarWorkspacePlacement>): SidebarWorkspacePlacement {
  return {
    workspaceKey: "host-a:ws-1",
    serverId: "host-a",
    workspaceId: "ws-1",
    projectViewKey: '["host-a","proj-1"]',
    projectName: "amble",
    projectKind: "git",
    workspaceKind: "worktree",
    name: "main",
    ...overrides,
  };
}

function entry(overrides: Partial<SidebarWorkspaceEntry>): SidebarWorkspaceEntry {
  return {
    ...placement({}),
    createdAt: null,
    lastUserMessageAt: null,
    workspaceDirectory: "/tmp/amble",
    workspaceDirectoryLabel: "amble",
    title: null,
    currentBranch: "main",
    archivingAt: null,
    diffStat: null,
    prHint: null,
    archiveHasUncommittedChanges: null,
    archiveUnpushedCommitCount: null,
    scripts: [],
    hasRunningScripts: false,
    statusBucket: "done",
    statusEnteredAt: null,
    waitingOn: 0,
    heartbeatCount: 0,
    ...overrides,
  };
}

function project(overrides: Partial<SidebarProjectEntry>): SidebarProjectEntry {
  return {
    viewKey: '["host-a","proj-1"]',
    projectName: "amble",
    projectKind: "git",
    iconWorkingDir: "/tmp/amble",
    hosts: [
      {
        serverId: "host-a",
        projectId: "proj-1",
        iconWorkingDir: "/tmp/amble",
        worktreeSupport: "supported",
      },
    ],
    workspaces: [placement({})],
    ...overrides,
  };
}

describe("buildLibraryProjects", () => {
  test("uses the agent directory title when the prompt stream has not hydrated", () => {
    const [built] = buildLibraryProjects({
      projects: [project({})],
      entries: new Map([["host-a:ws-1", entry({ lastPromptPreview: undefined })]]),
      conversationTitlesByWorkspaceKey: new Map([["host-a:ws-1", "Build the dashboard"]]),
    });
    expect(latestProjectWork(built!)?.preview).toBe("Build the dashboard");
  });

  test("uses Activity's top-level working count over a stale workspace summary", () => {
    const [built] = buildLibraryProjects({
      projects: [project({})],
      entries: new Map([["host-a:ws-1", entry({ statusBucket: "running" })]]),
      workingByViewKey: new Map([['["host-a","proj-1"]', 0]]),
    });
    expect(built?.running).toBe(false);
    expect(libraryProjectStatusLabelKey(built!)).toBe("idle");
  });
  test("keeps identical project names on different hosts distinct", () => {
    const projects = [
      project({ viewKey: '["host-a","proj-1"]', projectName: "amble" }),
      project({
        viewKey: '["host-b","proj-9"]',
        projectName: "amble",
        hosts: [
          {
            serverId: "host-b",
            projectId: "proj-9",
            iconWorkingDir: "/srv/amble",
            worktreeSupport: "supported",
          },
        ],
        workspaces: [
          placement({
            workspaceKey: "host-b:ws-9",
            serverId: "host-b",
            workspaceId: "ws-9",
            projectViewKey: '["host-b","proj-9"]',
          }),
        ],
      }),
    ];
    const entries = new Map<string, SidebarWorkspaceEntry>([
      ["host-a:ws-1", entry({})],
      [
        "host-b:ws-9",
        entry({ workspaceKey: "host-b:ws-9", serverId: "host-b", workspaceId: "ws-9" }),
      ],
    ]);

    const result = buildLibraryProjects({ projects, entries });
    expect(result).toHaveLength(2);
    expect(new Set(result.map((item) => item.viewKey)).size).toBe(2);
  });

  test("aggregates hosts and online count without merging identity", () => {
    const projects = [
      project({
        hosts: [
          {
            serverId: "host-a",
            projectId: "proj-1",
            iconWorkingDir: "/tmp/amble",
            worktreeSupport: "supported",
          },
          {
            serverId: "host-b",
            projectId: "proj-2",
            iconWorkingDir: "/srv/amble",
            worktreeSupport: "supported",
          },
        ],
      }),
    ];
    const result = buildLibraryProjects({
      projects,
      entries: new Map([["host-a:ws-1", entry({})]]),
      onlineServerIds: new Set(["host-a"]),
    });
    expect(result[0]?.hosts).toHaveLength(2);
    expect(result[0]?.onlineHostCount).toBe(1);
  });

  test("derives running from running scripts or an active agent", () => {
    const projects = [project({})];
    const scripts = buildLibraryProjects({
      projects,
      entries: new Map([["host-a:ws-1", entry({ hasRunningScripts: true })]]),
    });
    expect(scripts[0]?.running).toBe(true);
    expect(scripts[0]?.runningScripts).toBe(true);

    const agent = buildLibraryProjects({
      projects,
      entries: new Map([["host-a:ws-1", entry({ statusBucket: "running" })]]),
    });
    expect(agent[0]?.running).toBe(true);
    expect(agent[0]?.runningScripts).toBe(false);

    const idle = buildLibraryProjects({
      projects,
      entries: new Map([["host-a:ws-1", entry({ statusBucket: "done" })]]),
    });
    expect(idle[0]?.running).toBe(false);
  });

  test("distinguishes a running app service from a running command", () => {
    const baseScript = {
      scriptName: "mobile",
      hostname: "localhost",
      port: 8080,
      proxyUrl: null,
      lifecycle: "running" as const,
      health: "healthy" as const,
      exitCode: null,
      terminalId: null,
    };
    const app = buildLibraryProjects({
      projects: [project({})],
      entries: new Map([
        [
          "host-a:ws-1",
          entry({
            scripts: [{ ...baseScript, type: "service" as const }],
            hasRunningScripts: true,
          }),
        ],
      ]),
    });
    const command = buildLibraryProjects({
      projects: [project({})],
      entries: new Map([
        [
          "host-a:ws-1",
          entry({
            scripts: [{ ...baseScript, type: "script" as const, port: null }],
            hasRunningScripts: true,
          }),
        ],
      ]),
    });
    expect(app[0]?.runningAppService).toBe(true);
    expect(command[0]?.runningAppService).toBe(false);
  });

  test("collapses workspace status to the most urgent bucket", () => {
    const projects = [
      project({
        workspaces: [
          placement({ workspaceKey: "host-a:ws-1", workspaceId: "ws-1" }),
          placement({ workspaceKey: "host-a:ws-2", workspaceId: "ws-2" }),
        ],
      }),
    ];
    const result = buildLibraryProjects({
      projects,
      entries: new Map([
        ["host-a:ws-1", entry({ statusBucket: "running" })],
        ["host-a:ws-2", entry({ statusBucket: "needs_input" })],
      ]),
    });
    expect(result[0]?.statusBucket).toBe("needs_input");
    expect(libraryProjectStatusLabelKey(result[0]!)).toBe("needsInput");
  });

  test("keeps a permission request visible instead of labelling a running script as the app", () => {
    const result = buildLibraryProjects({
      projects: [project({})],
      entries: new Map([
        ["host-a:ws-1", entry({ statusBucket: "needs_input", hasRunningScripts: true })],
      ]),
    });
    // Attention wins the primary label; the running script is shown as its own badge.
    expect(result[0]?.runningScripts).toBe(true);
    expect(result[0]?.needsInput).toBe(true);
    expect(libraryProjectStatusLabelKey(result[0]!)).toBe("needsInput");
    expect(libraryProjectAttentionKey(result[0]!)).toBe("needsInput");
  });

  test("keeps a failure visible instead of labelling a running script as the app", () => {
    const result = buildLibraryProjects({
      projects: [project({})],
      entries: new Map([
        ["host-a:ws-1", entry({ statusBucket: "failed", hasRunningScripts: true })],
      ]),
    });
    expect(libraryProjectStatusLabelKey(result[0]!)).toBe("failed");
    expect(libraryProjectAttentionKey(result[0]!)).toBe("failed");
  });

  test("keeps a blocked sibling visible while the workspace summary runs", () => {
    // The workspace bucket is the latest-workspace summary ("running"), which would hide the
    // other blocked agents. The Activity agent-level breakdown must win.
    const result = buildLibraryProjects({
      projects: [project({})],
      entries: new Map([["host-a:ws-1", entry({ statusBucket: "running" })]]),
      attentionByViewKey: new Map([
        ['["host-a","proj-1"]', { total: 2, needsInput: 1, failed: 1, ready: 0 }],
      ]),
    });
    const built = result[0]!;
    expect(built.running).toBe(true);
    expect(built.needsInput).toBe(true);
    expect(built.failed).toBe(true);
    expect(built.attentionCount).toBe(2);
    expect(built.needsInputCount).toBe(1);
    expect(built.failedCount).toBe(1);
    expect(libraryProjectStatusLabelKey(built)).toBe("needsInput");
    expect(libraryProjectAttentionKey(built)).toBe("needsInput");
  });

  test("keys attention by project viewKey so same-named hosts stay distinct", () => {
    const projects = [
      project({ viewKey: '["host-a","proj-1"]', projectName: "amble" }),
      project({
        viewKey: '["host-b","proj-9"]',
        projectName: "amble",
        hosts: [
          {
            serverId: "host-b",
            projectId: "proj-9",
            iconWorkingDir: "/srv/amble",
            worktreeSupport: "supported",
          },
        ],
        workspaces: [
          placement({
            workspaceKey: "host-b:ws-9",
            serverId: "host-b",
            workspaceId: "ws-9",
            projectViewKey: '["host-b","proj-9"]',
          }),
        ],
      }),
    ];
    const result = buildLibraryProjects({
      projects,
      entries: new Map([
        ["host-a:ws-1", entry({})],
        ["host-b:ws-9", entry({})],
      ]),
      attentionByViewKey: new Map([
        ['["host-a","proj-1"]', { total: 1, needsInput: 1, failed: 0, ready: 0 }],
      ]),
    });
    const hostA = result.find((item) => item.viewKey === '["host-a","proj-1"]')!;
    const hostB = result.find((item) => item.viewKey === '["host-b","proj-9"]')!;
    expect(hostA.needsInput).toBe(true);
    expect(hostA.attentionCount).toBe(1);
    expect(hostB.needsInput).toBe(false);
    expect(hostB.attentionCount).toBe(0);
  });
});

describe("running semantics", () => {
  const build = (statusBucket: SidebarWorkspaceEntry["statusBucket"], hasRunningScripts = false) =>
    buildLibraryProjects({
      projects: [project({})],
      entries: new Map([["host-a:ws-1", entry({ statusBucket, hasRunningScripts })]]),
    })[0]!;

  test("running bucket is work in progress", () => {
    const built = build("running");
    expect(built.running).toBe(true);
    expect(libraryProjectStatusLabelKey(built)).toBe("working");
  });

  test("needs-input is not running and is not labelled working", () => {
    const built = build("needs_input");
    expect(built.running).toBe(false);
    expect(built.needsInput).toBe(true);
    expect(built.hasAttention).toBe(true);
    expect(libraryProjectStatusLabelKey(built)).toBe("needsInput");
  });

  test("ready-to-review is not running and is not labelled working", () => {
    const built = build("attention");
    expect(built.running).toBe(false);
    expect(built.ready).toBe(true);
    expect(libraryProjectStatusLabelKey(built)).toBe("ready");
  });

  test("failed is attention, not running", () => {
    const built = build("failed");
    expect(built.running).toBe(false);
    expect(built.failed).toBe(true);
    expect(libraryProjectStatusLabelKey(built)).toBe("failed");
  });

  test("a running script is labelled as a script, not as the app or preview", () => {
    const built = build("done", true);
    expect(built.running).toBe(true);
    expect(built.runningScripts).toBe(true);
    expect(libraryProjectStatusLabelKey(built)).toBe("scripts");
    expect(libraryProjectAttentionKey(built)).toBeNull();
  });

  test("running filter excludes a project whose agent only needs input", () => {
    const built = build("needs_input");
    const result = filterLibraryProjects({
      projects: [built],
      query: "",
      filter: "running",
      now: NOW,
    });
    expect(result).toHaveLength(0);
  });
});

describe("unknown / unhydrated state", () => {
  test("an absent entry reports unknown, never idle", () => {
    const [built] = buildLibraryProjects({ projects: [project({})], entries: new Map() });
    expect(built?.statusKnown).toBe(false);
    expect(built?.statusBucket).toBeNull();
    expect(built?.workspaces[0]?.statusBucket).toBeNull();
    expect(built?.running).toBe(false);
    expect(libraryProjectStatusLabelKey(built!)).toBe("unknown");
  });

  test("partial hydration aggregates only known workspaces and stays running when one is", () => {
    const projects = [
      project({
        workspaces: [
          placement({ workspaceKey: "host-a:ws-1", workspaceId: "ws-1" }),
          placement({ workspaceKey: "host-a:ws-2", workspaceId: "ws-2" }),
        ],
      }),
    ];
    const [built] = buildLibraryProjects({
      projects,
      entries: new Map([["host-a:ws-1", entry({ statusBucket: "running" })]]),
    });
    expect(built?.statusKnown).toBe(true);
    expect(built?.running).toBe(true);
    expect(built?.workspaces[1]?.statusBucket).toBeNull();
  });

  test("a known idle workspace plus an unhydrated one reports unavailable, not idle", () => {
    // One loaded idle workspace used to make the whole row claim "Idle" while a sibling
    // workspace had never reported. Idle is the absence of a claim, so incomplete coverage
    // must not assert it.
    const projects = [
      project({
        workspaces: [
          placement({ workspaceKey: "host-a:ws-1", workspaceId: "ws-1" }),
          placement({ workspaceKey: "host-a:ws-2", workspaceId: "ws-2" }),
        ],
      }),
    ];
    const [built] = buildLibraryProjects({
      projects,
      onlineServerIds: new Set(["host-a"]),
      entries: new Map([["host-a:ws-1", entry({ statusBucket: "done" })]]),
    });
    expect(built?.statusKnown).toBe(true);
    expect(built?.statusIncomplete).toBe(true);
    expect(built?.onlineHostCount).toBe(1);
    expect(libraryProjectRowStatusKey(built!)).toBe("unknown");
    expect(libraryProjectStatusLabelKey(built!)).toBe("unknown");
  });

  test("incomplete coverage never suppresses a positive known signal", () => {
    const build = (statusBucket: SidebarWorkspaceEntry["statusBucket"]) => {
      const projects = [
        project({
          workspaces: [
            placement({ workspaceKey: "host-a:ws-1", workspaceId: "ws-1" }),
            placement({ workspaceKey: "host-a:ws-2", workspaceId: "ws-2" }),
          ],
        }),
      ];
      const [built] = buildLibraryProjects({
        projects,
        onlineServerIds: new Set(["host-a"]),
        entries: new Map([["host-a:ws-1", entry({ statusBucket })]]),
      });
      expect(built?.statusIncomplete).toBe(true);
      return built!;
    };

    expect(libraryProjectRowStatusKey(build("running"))).toBe("working");
    expect(libraryProjectRowStatusKey(build("needs_input"))).toBe("needsInput");
    expect(libraryProjectRowStatusKey(build("attention"))).toBe("ready");
    expect(libraryProjectRowStatusKey(build("failed"))).toBe("failed");
  });

  test("a fully hydrated project still reports idle", () => {
    const projects = [
      project({
        workspaces: [
          placement({ workspaceKey: "host-a:ws-1", workspaceId: "ws-1" }),
          placement({ workspaceKey: "host-a:ws-2", workspaceId: "ws-2" }),
        ],
      }),
    ];
    const [built] = buildLibraryProjects({
      projects,
      onlineServerIds: new Set(["host-a"]),
      entries: new Map([
        ["host-a:ws-1", entry({ statusBucket: "done" })],
        ["host-a:ws-2", entry({ statusBucket: "done" })],
      ]),
    });
    expect(built?.statusIncomplete).toBe(false);
    expect(libraryProjectRowStatusKey(built!)).toBe("idle");
  });

  test("a disconnected second host still reports unavailable from cached data", () => {
    const projects = [
      project({
        workspaces: [
          placement({ workspaceKey: "host-a:ws-1", workspaceId: "ws-1" }),
          placement({ workspaceKey: "host-b:ws-1", workspaceId: "ws-1" }),
        ],
      }),
    ];
    const [built] = buildLibraryProjects({
      projects,
      onlineServerIds: new Set<string>(),
      entries: new Map([["host-a:ws-1", entry({ statusBucket: "done" })]]),
    });
    expect(built?.onlineHostCount).toBe(0);
    expect(libraryProjectRowStatusKey(built!)).toBe("unknown");
  });
});

describe("resolveLibraryHostFilters", () => {
  test("desktop Library is unfiltered by sidebar display preferences", () => {
    expect(resolveLibraryHostFilters({ isCompact: false, mobileServerIds: ["host-a"] })).toEqual(
      [],
    );
  });

  test("compact Library follows the phone host selection", () => {
    expect(
      resolveLibraryHostFilters({ isCompact: true, mobileServerIds: ["host-a", "host-b"] }),
    ).toEqual(["host-a", "host-b"]);
  });
});

describe("filterLibraryProjects", () => {
  const projects = buildLibraryProjects({
    projects: [
      project({ viewKey: "p-running", projectName: "Alpha" }),
      project({
        viewKey: "p-recent",
        projectName: "Beta",
        workspaces: [placement({ workspaceKey: "host-a:ws-2", workspaceId: "ws-2" })],
      }),
      project({
        viewKey: "p-idle",
        projectName: "Gamma",
        workspaces: [placement({ workspaceKey: "host-a:ws-3", workspaceId: "ws-3" })],
      }),
    ],
    entries: new Map([
      ["host-a:ws-1", entry({ statusBucket: "running", statusEnteredAt: new Date(NOW) })],
      [
        "host-a:ws-2",
        entry({
          workspaceKey: "host-a:ws-2",
          workspaceId: "ws-2",
          statusBucket: "done",
          statusEnteredAt: new Date(NOW - 1000),
        }),
      ],
    ]),
  });

  test("searches by project name", () => {
    const result = filterLibraryProjects({ projects, query: "alph", filter: "all", now: NOW });
    expect(result.map((item) => item.name)).toEqual(["Alpha"]);
  });

  test("searches by workspace branch", () => {
    const result = filterLibraryProjects({ projects, query: "main", filter: "all", now: NOW });
    expect(result).toHaveLength(3);
  });

  test("searches by host display name when provided", () => {
    const result = filterLibraryProjects({
      projects,
      query: "studio mac",
      filter: "all",
      now: NOW,
      hostNamesByServerId: new Map([["host-a", "Studio Mac"]]),
    });
    expect(result).toHaveLength(3);
  });

  test("running filter excludes idle projects", () => {
    const result = filterLibraryProjects({ projects, query: "", filter: "running", now: NOW });
    expect(result.map((item) => item.name)).toEqual(["Alpha"]);
  });

  test("recent filter uses the activity window", () => {
    const result = filterLibraryProjects({ projects, query: "", filter: "recent", now: NOW });
    expect(result.map((item) => item.name).sort()).toEqual(["Alpha", "Beta"]);

    const stale = filterLibraryProjects({
      projects,
      query: "",
      filter: "recent",
      now: NOW + LIBRARY_RECENT_WINDOW_MS + 1,
    });
    expect(stale).toHaveLength(0);
  });

  test("returns no projects when the query does not match", () => {
    const result = filterLibraryProjects({ projects, query: "zzz", filter: "all", now: NOW });
    expect(result).toHaveLength(0);
  });
});

describe("resolveLibraryProjectOpenTarget", () => {
  test("opens the most recently active workspace", () => {
    const [built] = buildLibraryProjects({
      projects: [
        project({
          workspaces: [
            placement({ workspaceKey: "host-a:ws-old", workspaceId: "ws-old" }),
            placement({ workspaceKey: "host-a:ws-new", workspaceId: "ws-new" }),
          ],
        }),
      ],
      entries: new Map([
        ["host-a:ws-old", entry({ statusBucket: "done", statusEnteredAt: new Date(NOW - 10000) })],
        ["host-a:ws-new", entry({ statusBucket: "running", statusEnteredAt: new Date(NOW) })],
      ]),
    });
    expect(pickProjectWorkspace(built!)?.workspaceId).toBe("ws-new");
    expect(resolveLibraryProjectOpenTarget(built!)).toEqual({
      kind: "workspace",
      serverId: "host-a",
      workspaceId: "ws-new",
    });
  });

  test("opens a new workspace for a project with none", () => {
    const [built] = buildLibraryProjects({
      projects: [project({ workspaces: [] })],
      entries: new Map(),
    });
    expect(resolveLibraryProjectOpenTarget(built!)).toEqual({
      kind: "new-workspace",
      serverId: "host-a",
      projectId: "proj-1",
      sourceDirectory: "/tmp/amble",
      displayName: "amble",
    });
  });
});

describe("default Library ordering", () => {
  const withActivity = (viewKey: string, name: string, at: number | null) =>
    buildLibraryProjects({
      projects: [project({ viewKey, projectName: name })],
      entries: new Map([
        [
          "host-a:ws-1",
          entry({ statusBucket: "done", statusEnteredAt: at === null ? null : new Date(at) }),
        ],
      ]),
    })[0]!;

  test("shows the most recently worked-on project first", () => {
    const projects = [
      withActivity("p-old", "Alpha", NOW - 90_000),
      withActivity("p-new", "Beta", NOW),
      withActivity("p-mid", "Gamma", NOW - 30_000),
    ];
    expect(orderLibraryProjects({ projects }).map((item) => item.name)).toEqual([
      "Beta",
      "Gamma",
      "Alpha",
    ]);
  });

  test("sorts projects with no reported activity last, by name", () => {
    const projects = [
      withActivity("p-none-b", "Beta", null),
      withActivity("p-none-a", "Alpha", null),
      withActivity("p-new", "Zeta", NOW),
    ];
    expect(orderLibraryProjects({ projects }).map((item) => item.name)).toEqual([
      "Zeta",
      "Alpha",
      "Beta",
    ]);
  });

  test("keeps an explicit pin order ahead of activity", () => {
    const projects = [
      withActivity("p-a", "Alpha", NOW),
      withActivity("p-b", "Beta", NOW - 10_000),
      withActivity("p-c", "Gamma", NOW - 20_000),
    ];
    expect(
      orderLibraryProjects({ projects, pinnedViewKeys: ["p-b", "p-c"] }).map((item) => item.name),
    ).toEqual(["Beta", "Gamma", "Alpha"]);
  });

  test("ignores pin keys that are not currently visible", () => {
    const projects = [withActivity("p-a", "Alpha", NOW), withActivity("p-b", "Beta", NOW - 1)];
    expect(
      orderLibraryProjects({ projects, pinnedViewKeys: ["gone", "p-b"] }).map((item) => item.name),
    ).toEqual(["Beta", "Alpha"]);
  });

  test("buildLibraryProjects applies the same pin and activity order", () => {
    const projects = [
      project({ viewKey: "p-b", projectName: "Beta" }),
      project({ viewKey: "p-a", projectName: "Alpha" }),
    ];
    const result = buildLibraryProjects({
      projects,
      entries: new Map([["host-a:ws-1", entry({ statusEnteredAt: new Date(NOW) })]]),
      pinnedViewKeys: ["p-b"],
    });
    expect(result.map((item) => item.name)).toEqual(["Beta", "Alpha"]);
  });
});

describe("row status and primary action", () => {
  const built = (input: { online: boolean }) =>
    buildLibraryProjects({
      projects: [project({})],
      entries: new Map([["host-a:ws-1", entry({ statusBucket: "done" })]]),
      onlineServerIds: input.online ? new Set(["host-a"]) : new Set(),
    })[0]!;

  test("reports Unavailable when every computer is offline", () => {
    expect(libraryProjectRowStatusKey(built({ online: false }))).toBe("unknown");
  });

  test("keeps the real status while a computer is online", () => {
    expect(libraryProjectRowStatusKey(built({ online: true }))).toBe("idle");
  });

  test("offers Open when a computer is online and Details when none is", () => {
    expect(libraryProjectPrimaryAction(built({ online: true }))).toBe("open");
    expect(libraryProjectPrimaryAction(built({ online: false }))).toBe("details");
  });
});

describe("latestProjectWork", () => {
  test("returns the newest workspace task with its reported time", () => {
    const result = buildLibraryProjects({
      projects: [
        project({
          workspaces: [
            placement({ workspaceKey: "host-a:ws-old", workspaceId: "ws-old" }),
            placement({ workspaceKey: "host-a:ws-new", workspaceId: "ws-new" }),
          ],
        }),
      ],
      entries: new Map([
        [
          "host-a:ws-old",
          entry({
            lastPromptPreview: "older task",
            statusEnteredAt: new Date(NOW - 10_000),
          }),
        ],
        [
          "host-a:ws-new",
          entry({
            workspaceKey: "host-a:ws-new",
            workspaceId: "ws-new",
            lastPromptPreview: "newer task",
            statusEnteredAt: new Date(NOW),
          }),
        ],
      ]),
    })[0]!;
    expect(latestProjectWork(result)).toEqual({
      preview: "newer task",
      at: new Date(NOW),
    });
  });

  test("returns null when no workspace reported a task", () => {
    const result = buildLibraryProjects({
      projects: [project({})],
      entries: new Map([["host-a:ws-1", entry({})]]),
    })[0]!;
    expect(latestProjectWork(result)).toBeNull();
  });
});

describe("computer scope", () => {
  test("scopes placements before choosing navigation, activity, search and empty state", () => {
    const original = project({
      hosts: [
        {
          serverId: "host-b",
          projectId: "proj-b",
          iconWorkingDir: "/b",
          worktreeSupport: "supported",
        },
        {
          serverId: "host-a",
          projectId: "proj-a",
          iconWorkingDir: "/a",
          worktreeSupport: "supported",
        },
      ],
      workspaces: [
        placement({}),
        placement({ serverId: "host-b", workspaceId: "ws-b", workspaceKey: "host-b:ws-b" }),
      ],
    });
    const entries = new Map([
      ["host-a:ws-1", entry({ statusBucket: "done", statusEnteredAt: new Date(NOW - 1000) })],
      [
        "host-b:ws-b",
        entry({
          serverId: "host-b",
          workspaceId: "ws-b",
          statusBucket: "running",
          statusEnteredAt: new Date(NOW),
          lastPromptPreview: "Other computer task",
        }),
      ],
    ]);
    const [scoped] = buildLibraryProjects({
      projects: scopeLibraryProjects([original], ["host-a"]),
      entries,
      onlineServerIds: new Set(["host-b"]),
    });
    expect(scoped!.hosts.map((host) => host.serverId)).toEqual(["host-a"]);
    expect(scoped!.iconWorkingDir).toBe("/a");
    expect(scoped!.workspaceCount).toBe(1);
    expect(scoped!.running).toBe(false);
    expect(libraryProjectPrimaryAction(scoped!)).toBe("details");
    expect(resolveLibraryProjectOpenTarget(scoped!)).toEqual({
      kind: "workspace",
      serverId: "host-a",
      workspaceId: "ws-1",
    });
    expect(
      filterLibraryProjects({
        projects: [scoped!],
        query: "Other computer task",
        filter: "all",
        now: NOW,
      }),
    ).toEqual([]);
    expect(scopeLibraryProjects([original], ["empty-host"])).toEqual([]);
    const all = [original];
    expect(scopeLibraryProjects(all, [])).toBe(all);
    expect(original.hosts).toHaveLength(2);
    expect(original.workspaces).toHaveLength(2);
  });
});

describe("Bot workspaces", () => {
  const botsLabels = {
    "amble.song.agent.v1": JSON.stringify({
      version: 1,
      dotId: "dot-1",
      name: "Bots",
      instructions: "Help",
      createdAt: 1,
    }),
  };
  const botsKeys = (agents: [string, { workspaceId: string; labels: Record<string, string> }][]) =>
    botsOnlyWorkspaceKeys([{ serverId: "host-a", agents: new Map(agents) }]);

  test("a workspace holding only Bot agents is not a project", () => {
    const keys = botsKeys([["a1", { workspaceId: "ws-1", labels: botsLabels }]]);
    expect(keys.has("host-a:ws-1")).toBe(true);
    expect(withoutBotsWorkspaces([project({})], keys)).toEqual([]);
  });

  test("a workspace that also holds an ordinary agent stays listed", () => {
    const keys = botsKeys([
      ["a1", { workspaceId: "ws-1", labels: botsLabels }],
      ["a2", { workspaceId: "ws-1", labels: {} }],
    ]);
    const projects = [project({})];
    expect(withoutBotsWorkspaces(projects, keys)).toBe(projects);
  });

  test("a project keeps its ordinary workspaces", () => {
    const keys = botsKeys([["a1", { workspaceId: "ws-1", labels: botsLabels }]]);
    const mixed = project({
      workspaces: [placement({}), placement({ workspaceKey: "host-a:ws-2", workspaceId: "ws-2" })],
    });
    const [kept] = withoutBotsWorkspaces([mixed], keys);
    expect(kept?.workspaces.map((workspace) => workspace.workspaceId)).toEqual(["ws-2"]);
  });
});
