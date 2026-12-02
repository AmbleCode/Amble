import { expect, test } from "vitest";
import {
  SubmoduleDetails,
  type SubmoduleContext,
  type SubmoduleChildObservation,
  type SubmodulePorts,
  type SubmoduleSelection,
} from "./submodule-details.js";

const old = "1".repeat(40),
  target = "2".repeat(40);
function fixture(count = 1) {
  const context: SubmoduleContext = {
    workspaceId: "parent",
    cwd: "/registered",
    common: "/registered/.git",
    gitDir: "/registered/.git",
    head: "3".repeat(40),
    sourceGeneration: "parent-state",
  };
  const paths = Array.from(
    { length: count },
    (_, i) => `vendor/module-${String(i).padStart(3, "0")}`,
  );
  const raw = {
    config: paths
      .map((p, i) => `submodule.m${i}.path\n${p}\0submodule.m${i}.url\n../private.git\0`)
      .join(""),
    tree: paths.map((p) => `160000 commit ${target}\t${p}\0`).join(""),
    index: paths.map((p) => `160000 ${target} 0\t${p}\0`).join(""),
    configurationIdentity: "current-and-indexed-config",
  };
  const children = new Map<string, SubmoduleChildObservation>(
    paths.map((p, i) => [
      p,
      {
        metadata: {
          cwd: `/registered/${p}`,
          gitDir: `/registered/.git/modules/m${i}`,
          form: "absorbed",
        },
        checkout: "present",
        currentOid: old,
        dirty: false,
        stateKey: `child-${i}`,
        paths: ["old-name.txt"],
      },
    ]),
  );
  let allowed = true,
    objectPresent = true,
    writes = 0,
    reads = 0;
  let changes = ["old-name.txt", "new-name.txt"];
  let forbiddenPath: string | null = null;
  let afterChild = async (_selection: string) => {};
  let finalCheck = async (_selections: readonly SubmoduleSelection[]) => {};
  const authorized: { path: string; write: boolean }[] = [];
  const ports: SubmodulePorts = {
    authorize: async () => {
      if (!allowed) throw new Error("GIT_TOOLS_DENIED");
    },
    parent: async () => {
      reads++;
      return { ...raw };
    },
    child: async (_context, observation) => {
      const child = children.get(observation.path)!;
      const result = { ...child, metadata: child.metadata ? { ...child.metadata } : null };
      await afterChild(observation.path);
      return result;
    },
    authorizePath: async (_context, path, write) => {
      authorized.push({ path, write });
      if (path === forbiddenPath) throw new Error("GIT_TOOLS_PATH_DENIED");
    },
    authorizePlacement: async (_context, path, write) => {
      authorized.push({ path, write });
      if (path === forbiddenPath) throw new Error("GIT_TOOLS_PATH_DENIED");
    },
    finalAuthority: async (_context, selections) => {
      await finalCheck(selections);
    },
    beforeWrite: async () => {},
    verifyCommit: async () => objectPresent,
    changedPaths: async () => changes,
    checkout: async (_context, selection, oid) => {
      writes++;
      children.set(selection.observation.path, {
        ...selection.child,
        currentOid: oid,
        dirty: false,
        stateKey: "after-checkout",
      });
    },
  };
  const owner = new SubmoduleDetails(ports);
  const operation = (page: Awaited<ReturnType<typeof owner.details>>, row = 0) => ({
    moduleId: page.rows[row]!.moduleId,
    modulesToken: page.modulesToken,
    target: "recorded" as const,
    targetOid: target,
  });
  return {
    context,
    paths,
    raw,
    children,
    ports,
    owner,
    operation,
    authorized,
    writes: () => writes,
    reads: () => reads,
    deny: () => {
      allowed = false;
    },
    missingObject: () => {
      objectPresent = false;
    },
    denyPath: (path: string) => {
      forbiddenPath = path;
    },
    changedPaths: (affected: string[]) => {
      changes = affected;
    },
    afterChild: (callback: typeof afterChild) => {
      afterChild = callback;
    },
    finalCheck: (callback: typeof finalCheck) => {
      finalCheck = callback;
    },
  };
}

test("definition-free gitlink projects no configuration provenance and private URLs never leave the owner", async () => {
  const f = fixture(2);
  f.raw.config = `submodule.m1.path\n${f.paths[1]}\0submodule.m1.url\nhttps://secret:credential@private.invalid/repo\0submodule.m1.branch\n.\0`;
  const page = await f.owner.details(f.context, {});
  expect(page.rows[0]).toMatchObject({ name: null, configuredBranch: null, updateMode: null });
  expect(page.rows[1]).toMatchObject({ name: "m1", configuredBranch: ".", updateMode: null });
  expect(JSON.stringify(page)).not.toMatch(/secret|credential|private.invalid|gitDir/);
  f.owner.dispose();
});
test("cursor keeps one review across pages and rejects forged, stale and cross-source selections", async () => {
  const f = fixture(3);
  const first = await f.owner.details(f.context, { limit: 1 });
  const next = await f.owner.details({ ...f.context }, { limit: 1, cursor: first.nextCursor });
  expect(next.modulesToken).toBe(first.modulesToken);
  expect(next.rows[0]!.path).toBe(f.paths[1]);
  await expect(f.owner.details(f.context, { cursor: first.nextCursor! + "x" })).rejects.toThrow(
    "INVALID_CURSOR",
  );
  await expect(
    f.owner.details({ ...f.context, workspaceId: "other" }, { cursor: first.nextCursor }),
  ).rejects.toThrow("STALE_SELECTION");
  f.raw.configurationIdentity = "changed-current-config";
  await expect(f.owner.checkout(f.context, f.operation(first))).rejects.toThrow("STALE_SELECTION");
  expect(f.writes()).toBe(0);
});
test("dirty, unmerged, absent and unavailable-object selections do not dispatch", async () => {
  for (const kind of ["dirty", "unmerged", "absent", "missing-object"] as const) {
    const f = fixture();
    if (kind === "dirty") f.children.get(f.paths[0]!)!.dirty = true;
    if (kind === "unmerged") f.raw.index = `160000 ${old} 1\t${f.paths[0]}\0`;
    if (kind === "absent")
      f.children.set(f.paths[0]!, {
        metadata: null,
        checkout: "absent",
        currentOid: null,
        dirty: null,
        stateKey: "absent",
        paths: [],
      });
    if (kind === "missing-object") f.missingObject();
    const page = await f.owner.details(f.context, {});
    await expect(f.owner.checkout(f.context, f.operation(page))).rejects.toThrow(
      "GIT_TOOLS_SUBMODULE_",
    );
    expect(f.writes()).toBe(0);
    f.owner.dispose();
  }
});
test("selected recorded/index identity and both rename paths retain current plus historical write admission", async () => {
  const f = fixture();
  const page = await f.owner.details(f.context, {});
  await expect(
    f.owner.checkout(f.context, { ...f.operation(page), targetOid: old }),
  ).rejects.toThrow("TARGET_UNAVAILABLE");
  f.denyPath(`${f.paths[0]}/old-name.txt`);
  await expect(f.owner.checkout(f.context, f.operation(page))).rejects.toThrow("PATH_DENIED");
  expect(f.writes()).toBe(0);
  f.denyPath(`${f.paths[0]}/new-name.txt`);
  await expect(f.owner.checkout(f.context, f.operation(page))).rejects.toThrow("PATH_DENIED");
  expect(f.authorized).toContainEqual({ path: `${f.paths[0]}/old-name.txt`, write: true });
  expect(f.writes()).toBe(0);
});
test("checkout completion contains its actual later-page immutable identity and a fresh review", async () => {
  const f = fixture(30);
  const first = await f.owner.details(f.context, { limit: 25 });
  const later = await f.owner.details(f.context, { cursor: first.nextCursor });
  const op = f.operation(later, 3);
  const finish = await f.owner.checkout(f.context, op);
  expect(f.writes()).toBe(1);
  const page = await finish({ ...f.context, sourceGeneration: "post-effect-state" });
  expect(page.rows[0]).toMatchObject({
    moduleId: op.moduleId,
    path: f.paths[28],
    currentOid: target,
    dirty: false,
    checkout: "present",
  });
  expect(page.modulesToken).not.toBe(op.modulesToken);
  await expect(f.owner.checkout(f.context, op)).rejects.toThrow("STALE_SELECTION");
  expect(f.writes()).toBe(1);
});
test("late parent drift or authority withdrawal after one dispatch is UNKNOWN without retry", async () => {
  for (const kind of ["parent", "authority"] as const) {
    const f = fixture();
    const page = await f.owner.details(f.context, {});
    const finish = await f.owner.checkout(f.context, f.operation(page));
    if (kind === "parent") f.raw.index = `160000 ${old} 0\t${f.paths[0]}\0`;
    else f.deny();
    await expect(finish(f.context)).rejects.toThrow("RESULT_UNKNOWN_REFRESH_REQUIRED");
    expect(f.writes()).toBe(1);
  }
});
test("final retained-set admission rejects first child withdrawal during the later child observation", async () => {
  const f = fixture(2);
  let firstAllowed = true;
  f.afterChild(async (p) => {
    if (p === f.paths[1]) firstAllowed = false;
  });
  f.finalCheck(async (selections) => {
    expect(selections.map((s) => s.observation.path)).toEqual(f.paths);
    if (!firstAllowed) throw new Error("GIT_TOOLS_DENIED");
  });
  await expect(f.owner.details(f.context, {})).rejects.toThrow("GIT_TOOLS_DENIED");
  expect(f.writes()).toBe(0);
});
test("final child await cannot conceal current definition or index drift", async () => {
  const f = fixture(2);
  f.afterChild(async (p) => {
    if (p === f.paths[1]) f.raw.configurationIdentity = "late-change";
  });
  await expect(f.owner.details(f.context, {})).rejects.toThrow("STALE_SELECTION");
  expect(f.writes()).toBe(0);
});
test("unsafe display, invalid changed path, initial denial and disposed owner never grant dispatch", async () => {
  const f = fixture();
  f.raw.config += "submodule.m0.branch\nhttps://user:password@example.invalid/repo\0";
  await expect(f.owner.details(f.context, {})).rejects.toThrow("SUBMODULE_INVALID_CONFIG");
  const g = fixture(),
    page = await g.owner.details(g.context, {});
  g.changedPaths(["../../private"]);
  await expect(g.owner.checkout(g.context, g.operation(page))).rejects.toThrow("PATH_DENIED");
  expect(g.writes()).toBe(0);
  const h = fixture();
  h.deny();
  await expect(h.owner.details(h.context, {})).rejects.toThrow("DENIED");
  expect(h.reads()).toBe(0);
  g.owner.dispose();
  await expect(g.owner.details(g.context, {})).rejects.toThrow("DENIED");
});
