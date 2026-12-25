// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, test } from "vitest";
import type { ProjectDescriptor, WorkspaceDescriptor } from "@/stores/session-store";
import { CHAT_PROJECT_VIEW_KEY } from "./chat-project";
import {
  buildWorkspaceStructure,
  createProjectViewKey,
  type WorkspaceSort,
} from "./workspace-structure";

function buildWorkspaceStructureProjects(input: {
  sessions: Parameters<typeof buildWorkspaceStructure>[0]["sessions"];
  workspaceSort?: WorkspaceSort;
}) {
  return buildWorkspaceStructure(input).projects;
}

function project(input: {
  id: string;
  key: string | null;
  root: string;
  name?: string;
}): ProjectDescriptor {
  return {
    projectId: input.id,
    projectKey: input.key,
    projectDisplayName: input.name ?? "acme/app",
    projectCustomName: null,
    projectRootPath: input.root,
    projectKind: "git",
  };
}

function workspace(id: string, projectId: string | null, root: string): WorkspaceDescriptor {
  return {
    createdAt: null,
    lastUserMessageAt: null,
    id,
    projectId,
    projectDisplayName: projectId === null ? null : "acme/app",
    projectCustomName: null,
    projectRootPath: projectId === null ? null : root,
    workspaceDirectory: root,
    projectKind: projectId === null ? null : "git",
    workspaceKind: "local_checkout",
    name: "main",
    status: "done",
    statusEnteredAt: null,
    archivingAt: null,
    diffStat: null,
    scripts: [],
  };
}

describe("buildWorkspaceStructureProjects", () => {
  test("attaches workspaces when the store hands over one-shot Map iterators", () => {
    // The session store passes `map.values()`, which can be read once. Reading workspaces twice
    // (grouping, then attaching) used to leave every project without its workspaces.
    const key = "remote:github.com/acme/app";
    const projects = new Map([
      ["prj_main", project({ id: "prj_main", key, root: "/repo/app" })],
      ["prj_tree", project({ id: "prj_tree", key, root: "/repo/app-wt" })],
    ]);
    const workspaces = new Map([
      ["ws-main", workspace("ws-main", "prj_main", "/repo/app")],
      [
        "ws-tree",
        { ...workspace("ws-tree", "prj_tree", "/repo/app-wt"), workspaceKind: "worktree" as const },
      ],
    ]);

    const result = buildWorkspaceStructureProjects({
      sessions: [
        { serverId: "host-a", projects: projects.values(), workspaces: workspaces.values() },
      ],
    });

    expect(result).toHaveLength(1);
    expect(result[0]?.workspaceKeys.toSorted()).toEqual(["host-a:ws-main", "host-a:ws-tree"]);
  });

  test("groups the same project key across hosts and keeps host-local ids", () => {
    const key = "remote:github.com/acme/app";
    const result = buildWorkspaceStructureProjects({
      sessions: [
        {
          serverId: "host-a",
          projects: [project({ id: "prj_a", key, root: "/a/app" })],
          workspaces: [workspace("ws-a", "prj_a", "/a/app")],
        },
        {
          serverId: "host-b",
          projects: [project({ id: "prj_b", key, root: "/b/app" })],
          workspaces: [workspace("ws-b", "prj_b", "/b/app")],
        },
      ],
    });

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      viewKey: key,
      projectKey: key,
      hosts: [
        { serverId: "host-a", projectId: "prj_a" },
        { serverId: "host-b", projectId: "prj_b" },
      ],
      workspaceKeys: ["host-a:ws-a", "host-b:ws-b"],
    });
  });

  test("groups every project that shares a key on one host and keeps all their workspaces", () => {
    const key = "remote:github.com/acme/app";
    const result = buildWorkspaceStructureProjects({
      sessions: [
        {
          serverId: "host-a",
          projects: [
            project({ id: "prj_one", key, root: "/repos/one" }),
            project({ id: "prj_two", key, root: "/repos/two" }),
          ],
          workspaces: [
            workspace("ws-one", "prj_one", "/repos/one"),
            workspace("ws-two", "prj_two", "/repos/two"),
          ],
        },
      ],
    });

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ viewKey: key, projectKey: key });
    expect(result[0]?.hosts).toHaveLength(1);
    expect([...(result[0]?.workspaceKeys ?? [])].sort()).toEqual([
      "host-a:ws-one",
      "host-a:ws-two",
    ]);
  });

  test("lists a repository's worktrees under the repository, with the main checkout as the placement", () => {
    const key = "remote:github.com/example-org/example-project";
    const named = (id: string, name: string, root: string) => project({ id, key, root, name });
    const worktree = (id: string, projectId: string, root: string): WorkspaceDescriptor => ({
      ...workspace(id, projectId, root),
      workspaceKind: "worktree",
    });
    const projects = [
      named(
        "prj_wt_a",
        "amble-integration-final-20261115",
        "/amble/amble-integration-final-20261115",
      ),
      named("prj_main", "LyreStudio", "/home/dev/GitHub/LyreStudio"),
      named("prj_wt_b", "amble-on-amble-20261108", "/amble/amble-on-amble-20261108"),
    ];
    const workspaces = [
      worktree("ws-a", "prj_wt_a", "/amble/amble-integration-final-20261115"),
      worktree("ws-b", "prj_wt_b", "/amble/amble-on-amble-20261108"),
    ];
    const build = (list: ProjectDescriptor[]) =>
      buildWorkspaceStructureProjects({
        sessions: [{ serverId: "host-a", projects: list, workspaces }],
      });

    const forward = build(projects);
    const reversed = build(projects.toReversed());

    for (const result of [forward, reversed]) {
      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        viewKey: key,
        projectName: "LyreStudio",
        hosts: [{ serverId: "host-a", projectId: "prj_main" }],
      });
      expect([...(result[0]?.workspaceKeys ?? [])].sort()).toEqual(["host-a:ws-a", "host-a:ws-b"]);
    }
  });

  test("prefers the project that owns a main checkout workspace as the placement", () => {
    const key = "remote:github.com/acme/app";
    const result = buildWorkspaceStructureProjects({
      sessions: [
        {
          serverId: "host-a",
          projects: [
            project({ id: "prj_linked", key, root: "/w/a", name: "feature-a" }),
            project({ id: "prj_home", key, root: "/home/my-app-folder", name: "my-app-folder" }),
          ],
          workspaces: [
            { ...workspace("ws-linked", "prj_linked", "/w/a"), workspaceKind: "worktree" },
            workspace("ws-home", "prj_home", "/home/my-app-folder"),
          ],
        },
      ],
    });

    expect(result).toHaveLength(1);
    expect(result[0]?.hosts[0]?.projectId).toBe("prj_home");
  });

  test("keeps the earlier per-project view keys so saved order and collapsed state migrate", () => {
    const key = "remote:github.com/acme/app";
    const result = buildWorkspaceStructureProjects({
      sessions: [
        {
          serverId: "host-a",
          projects: [
            project({ id: "prj_one", key, root: "/repos/one" }),
            project({ id: "prj_two", key, root: "/repos/two" }),
          ],
          workspaces: [],
        },
      ],
    });

    expect(result).toHaveLength(1);
    expect([...(result[0]?.previousViewKeys ?? [])].sort()).toEqual(
      [
        createProjectViewKey({ kind: "placement", serverId: "host-a", projectId: "prj_one" }),
        createProjectViewKey({ kind: "placement", serverId: "host-a", projectId: "prj_two" }),
      ].sort(),
    );
  });

  test("keeps projects without persisted keys scoped to their host", () => {
    const result = buildWorkspaceStructureProjects({
      sessions: [
        {
          serverId: "host-a",
          projects: [project({ id: "/workspace/app", key: null, root: "/workspace/app" })],
          workspaces: [],
        },
        {
          serverId: "host-b",
          projects: [project({ id: "/workspace/app", key: null, root: "/workspace/app" })],
          workspaces: [],
        },
      ],
    });

    expect(result).toHaveLength(2);
    expect(result.map((item) => item.projectKey)).toEqual([null, null]);
    expect(new Set(result.map((item) => item.viewKey)).size).toBe(2);
  });

  test("keeps opaque project keys separate from placement view keys", () => {
    const placementShapedKey = createProjectViewKey({
      kind: "placement",
      serverId: "host-a",
      projectId: "prj_b",
    });
    const result = buildWorkspaceStructureProjects({
      sessions: [
        {
          serverId: "host-a",
          projects: [
            project({ id: "prj_a", key: placementShapedKey, root: "/repos/a" }),
            project({ id: "prj_b", key: null, root: "/repos/b" }),
          ],
          workspaces: [],
        },
      ],
    });

    expect(result).toHaveLength(2);
    expect(new Set(result.map((item) => item.viewKey)).size).toBe(2);
    expect(result.find((item) => item.projectKey === placementShapedKey)?.viewKey).toBe(
      placementShapedKey,
    );
  });
});

test("sorts by creation or human prompt without changing picker name order", () => {
  const old = {
    ...workspace("old", "p", "/p"),
    name: "A",
    createdAt: new Date("2026-01-01"),
    lastUserMessageAt: new Date("2026-03-01"),
  };
  const fresh = {
    ...workspace("fresh", "p", "/p"),
    name: "B",
    createdAt: new Date("2026-02-01"),
    lastUserMessageAt: null,
  };
  const sessions = [
    {
      serverId: "host",
      projects: [project({ id: "p", key: "p", root: "/p" })],
      workspaces: [old, fresh],
    },
  ];
  expect(
    buildWorkspaceStructureProjects({ sessions, workspaceSort: "created" })[0].workspaceKeys,
  ).toEqual(["host:fresh", "host:old"]);
  expect(
    buildWorkspaceStructureProjects({ sessions, workspaceSort: "lastPrompt" })[0].workspaceKeys,
  ).toEqual(["host:old", "host:fresh"]);
  expect(buildWorkspaceStructureProjects({ sessions })[0].workspaceKeys).toEqual([
    "host:old",
    "host:fresh",
  ]);
});

test("time ties use workspace identity so renaming cannot move Created rows", () => {
  const a = { ...workspace("a", "p", "/p"), name: "Z", createdAt: new Date("2026-01-01") };
  const b = { ...workspace("b", "p", "/p"), name: "A", createdAt: a.createdAt };
  const sessions = [
    { serverId: "h", projects: [project({ id: "p", key: "p", root: "/p" })], workspaces: [b, a] },
  ];
  expect(
    buildWorkspaceStructureProjects({ sessions, workspaceSort: "created" })[0].workspaceKeys,
  ).toEqual(["h:a", "h:b"]);
  a.name = "A";
  b.name = "Z";
  expect(
    buildWorkspaceStructureProjects({ sessions, workspaceSort: "created" })[0].workspaceKeys,
  ).toEqual(["h:a", "h:b"]);
});

test("shares one Chats header across computers and remembers each computer's old key", () => {
  const chats = (id: string, root: string): ProjectDescriptor => ({
    ...project({ id, key: null, root, name: "Chats" }),
    projectKind: "non_git",
  });
  const result = buildWorkspaceStructureProjects({
    sessions: [
      {
        serverId: "host-a",
        projects: [chats("prj_a", "C:\\home\\chat-workspaces\\Chats")],
        workspaces: [workspace("ws-a", "prj_a", "C:/home/chat-workspaces/Chats/one")],
      },
      {
        serverId: "host-b",
        projects: [chats("prj_b", "/home/b/chat-workspaces/Chats")],
        workspaces: [workspace("ws-b", "prj_b", "/home/b/chat-workspaces/Chats/two")],
      },
    ],
  });

  expect(result).toHaveLength(1);
  expect(result[0]?.viewKey).toBe(CHAT_PROJECT_VIEW_KEY);
  expect(result[0]?.hosts.map((host) => [host.serverId, host.projectId])).toEqual([
    ["host-a", "prj_a"],
    ["host-b", "prj_b"],
  ]);
  expect(result[0]?.workspaceKeys.toSorted()).toEqual(["host-a:ws-a", "host-b:ws-b"]);
  expect(result[0]?.previousViewKeys).toEqual([
    createProjectViewKey({ kind: "placement", serverId: "host-a", projectId: "prj_a" }),
    createProjectViewKey({ kind: "placement", serverId: "host-b", projectId: "prj_b" }),
  ]);
});

test("orders Chats from every computer together by last prompt instead of by computer", () => {
  const chats = (id: string, root: string): ProjectDescriptor => ({
    ...project({ id, key: null, root, name: "Chats" }),
    projectKind: "non_git",
  });
  const chat = (id: string, projectId: string, root: string, at: string): WorkspaceDescriptor => ({
    ...workspace(id, projectId, root),
    createdAt: new Date(at),
    lastUserMessageAt: new Date(at),
  });
  const result = buildWorkspaceStructureProjects({
    workspaceSort: "lastPrompt",
    sessions: [
      {
        serverId: "host-a",
        projects: [chats("prj_a", "C:\\home\\chat-workspaces\\Chats")],
        workspaces: [
          chat("older", "prj_a", "C:/home/chat-workspaces/Chats/older", "2026-12-15T10:00:00Z"),
          chat("newest", "prj_a", "C:/home/chat-workspaces/Chats/newest", "2026-12-17T10:00:00Z"),
        ],
      },
      {
        serverId: "host-b",
        projects: [chats("prj_b", "/home/b/chat-workspaces/Chats")],
        workspaces: [
          chat("middle", "prj_b", "/home/b/chat-workspaces/Chats/middle", "2026-12-16T10:00:00Z"),
        ],
      },
    ],
  });

  expect(result).toHaveLength(1);
  expect(result[0]?.workspaceKeys).toEqual(["host-a:newest", "host-b:middle", "host-a:older"]);
});

describe("workspaces with no project", () => {
  test("collect into one list across hosts and never become a project", () => {
    const sessions = [
      {
        serverId: "host-a",
        projects: [project({ id: "p", key: "p", root: "/p" })],
        workspaces: [
          { ...workspace("owned", "p", "/p"), name: "owned" },
          { ...workspace("scratch-b", null, "/home/a/.amble/workspaces/b"), name: "beta" },
        ],
      },
      {
        serverId: "host-b",
        projects: [],
        workspaces: [
          { ...workspace("scratch-a", null, "/home/b/.amble/workspaces/a"), name: "alpha" },
        ],
      },
    ];

    const structure = buildWorkspaceStructure({ sessions });

    expect(structure.projects.map((item) => item.workspaceKeys)).toEqual([["host-a:owned"]]);
    expect(structure.unownedWorkspaceKeys).toEqual(["host-b:scratch-a", "host-a:scratch-b"]);
  });

  test("follow the active workspace sort", () => {
    const older = {
      ...workspace("older", null, "/w/older"),
      name: "A",
      createdAt: new Date("2026-01-01"),
    };
    const newer = {
      ...workspace("newer", null, "/w/newer"),
      name: "B",
      createdAt: new Date("2026-02-01"),
    };
    const sessions = [{ serverId: "h", projects: [], workspaces: [older, newer] }];

    expect(buildWorkspaceStructure({ sessions }).unownedWorkspaceKeys).toEqual([
      "h:older",
      "h:newer",
    ]);
    expect(
      buildWorkspaceStructure({ sessions, workspaceSort: "created" }).unownedWorkspaceKeys,
    ).toEqual(["h:newer", "h:older"]);
  });
});
