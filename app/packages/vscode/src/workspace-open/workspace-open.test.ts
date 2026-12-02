import { readFileSync } from "node:fs";
import { describe, expect, test, vi } from "vitest";
import { chooseFolder } from "./folder";
import { openWorkspaceInAmble, type WorkspaceOpenPorts } from "./flow";
import { createWorkspaceOffer, offerKey } from "./offer";
import { buildWorkspaceRoute } from "./route";
import { describeRegisterFailure } from "./errors";
import { isStudioRoute } from "../../../app/src/features/app-development/vscode-studio/protocol";

const f = (fsPath: string, scheme = "file") => ({ name: fsPath, scheme, fsPath });

function ports(over: Partial<WorkspaceOpenPorts> = {}) {
  const p: WorkspaceOpenPorts = {
    isTrusted: () => true,
    folders: () => [f("/work/a")],
    pickFolder: async (fs) => fs[0],
    selectedHostLabel: () => "My PC",
    chooseHost: async () => {},
    confirm: vi.fn(async () => true),
    register: vi.fn(async () => ({ workspaceId: "w1", name: "a" })),
    openAmble: vi.fn(() => true),
    info: vi.fn(),
    error: vi.fn(),
    ...over,
  };
  return { p };
}

describe("folder selection", () => {
  test("none, non-file, single, multi", () => {
    expect(chooseFolder(undefined).kind).toBe("none");
    expect(chooseFolder([f("/x", "vscode-vfs")]).kind).toBe("none");
    expect(chooseFolder([f("/x"), f("/y", "untitled")]).kind).toBe("single");
    expect(chooseFolder([f("/x"), f("/y")]).kind).toBe("many");
  });
});

describe("open flow", () => {
  test("untrusted blocks everything", async () => {
    const { p } = ports({ isTrusted: () => false });
    expect(await openWorkspaceInAmble(p)).toBe("untrusted");
    expect(p.confirm).not.toHaveBeenCalled();
    expect(p.register).not.toHaveBeenCalled();
  });
  test("no folder shows a message", async () => {
    const { p } = ports({ folders: () => [f("/x", "vscode-vfs")] });
    expect(await openWorkspaceInAmble(p)).toBe("no-folder");
    expect(p.info).toHaveBeenCalled();
  });
  test("multi-root picks; cancelled pick aborts silently", async () => {
    const a = ports({ folders: () => [f("/a"), f("/b")], pickFolder: async (fs) => fs[1] });
    expect(await openWorkspaceInAmble(a.p)).toBe("opened");
    expect(a.p.register).toHaveBeenCalledWith("/b");
    const b = ports({ folders: () => [f("/a"), f("/b")], pickFolder: async () => undefined });
    expect(await openWorkspaceInAmble(b.p)).toBe("cancelled");
    expect(b.p.error).not.toHaveBeenCalled();
  });
  test("cancelled host chooser aborts silently before consent", async () => {
    const { p } = ports({ selectedHostLabel: () => undefined });
    expect(await openWorkspaceInAmble(p)).toBe("cancelled");
    expect(p.confirm).not.toHaveBeenCalled();
    expect(p.error).not.toHaveBeenCalled();
  });
  test("chooser runs when no host, then consent names path and host", async () => {
    let label: string | undefined;
    const { p } = ports({
      selectedHostLabel: () => label,
      chooseHost: async () => {
        label = "Home";
      },
    });
    await openWorkspaceInAmble(p);
    expect(p.confirm).toHaveBeenCalledWith(
      "Open /work/a in Amble on Home? Amble agents on that computer will be able to read and edit this folder.",
      "Open in Amble",
    );
  });
  test("declining never registers", async () => {
    const { p } = ports({ confirm: async () => false });
    expect(await openWorkspaceInAmble(p)).toBe("declined");
    expect(p.register).not.toHaveBeenCalled();
    expect(p.openAmble).not.toHaveBeenCalled();
  });
  test("host error is surfaced, no success, no retry", async () => {
    const { p } = ports({
      register: vi.fn(async () => {
        throw new Error("Path does not exist");
      }),
    });
    expect(await openWorkspaceInAmble(p)).toBe("failed");
    expect(p.register).toHaveBeenCalledTimes(1);
    expect(p.openAmble).not.toHaveBeenCalled();
    const msg = vi.mocked(p.error).mock.calls[0]![0];
    expect(msg).toContain("Path does not exist");
    expect(msg).toContain("own computer");
  });
  test("missing workspace id falls back to the project list", async () => {
    const { p } = ports({ register: async () => ({ name: "Proj" }) });
    expect(await openWorkspaceInAmble(p)).toBe("opened-list");
    expect(vi.mocked(p.info).mock.calls[0]![0]).toContain("Proj");
  });
  test("route builder passes the Studio sanitizer", async () => {
    const { p } = ports({ register: async () => ({ workspaceId: "C:\\Users\\me\\proj" }) });
    let built: string | undefined;
    vi.mocked(p.openAmble).mockImplementation((b) => {
      built = b?.("srv_1");
      return true;
    });
    await openWorkspaceInAmble(p);
    expect(built).toMatch(/^\/h\/srv_1\/workspace\/b64_/);
    expect(isStudioRoute(built)).toBe(true);
  });
});

describe("routes and errors", () => {
  test("url-safe ids stay plain; bad ids refused", () => {
    expect(buildWorkspaceRoute("abc", "w-1.x")).toBe("/h/abc/workspace/w-1.x");
    expect(isStudioRoute("/h/abc/workspace/w-1.x")).toBe(true);
    expect(buildWorkspaceRoute("a/b", "w")).toBeUndefined();
    expect(buildWorkspaceRoute("abc", " ")).toBeUndefined();
  });
  test("failure text is one line and bounded", () => {
    const text = describeRegisterFailure(new Error("a\nb".padEnd(2000, "x")), "/p", "H");
    expect(text).not.toContain("\n");
    expect(text.length).toBeLessThan(700);
    expect(describeRegisterFailure({ code: "AMBLE_HOST_UNTRUSTED" }, "/p", "H")).toContain(
      "Trust",
    );
  });
});

describe("offer", () => {
  const mk = (over: Record<string, unknown> = {}) => {
    const store = new Map<string, boolean>();
    const open = vi.fn(async () => {});
    let choice: string | undefined = "Not now";
    const show = vi.fn(async () => choice);
    const o = createWorkspaceOffer({
      enabled: () => true,
      isTrusted: () => true,
      hostSelected: () => true,
      folderPath: () => "/work/a",
      get: (k) => store.get(k),
      set: (k, v) => void store.set(k, v),
      show,
      open,
      ...over,
    });
    return { o, store, open, show, pick: (c?: string) => (choice = c) };
  };
  test("once per session; hashed key; never auto-opens", async () => {
    const t = mk();
    expect(await t.o.maybeOffer()).toBe(true);
    expect(await t.o.maybeOffer()).toBe(false);
    expect(t.show).toHaveBeenCalledTimes(1);
    expect(t.open).not.toHaveBeenCalled();
    expect(offerKey("/secret-dir/a")).not.toContain("secret");
  });
  test("Open runs the flow; Do not ask again persists a hash key", async () => {
    const a = mk();
    a.pick("Open in Amble");
    await a.o.maybeOffer();
    expect(a.open).toHaveBeenCalled();
    const b = mk();
    b.pick("Don't ask again");
    await b.o.maybeOffer();
    expect([...b.store.keys()]).toEqual([offerKey("/work/a")]);
    const c = mk({ get: () => true });
    expect(await c.o.maybeOffer()).toBe(false);
  });
  test("setting off, untrusted, no host, no folder", async () => {
    for (const over of [
      { enabled: () => false },
      { isTrusted: () => false },
      { hostSelected: () => false },
      { folderPath: () => undefined },
    ]) {
      const t = mk(over);
      expect(await t.o.maybeOffer()).toBe(false);
      expect(t.show).not.toHaveBeenCalled();
    }
  });
});

describe("contributions", () => {
  const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  const ids = new Set<string>(pkg.contributes.commands.map((c: { command: string }) => c.command));
  test("command and setting exist; menus reference real commands", () => {
    const command = pkg.contributes.commands.find(
      (c: { command: string }) => c.command === "lyre.openWorkspaceInAmble",
    );
    expect(command.title).toBe("Amble: Open This Folder in Amble");
    expect(pkg.contributes.configuration.properties["lyre.workspace.offerToOpen"].default).toBe(
      true,
    );
    for (const items of Object.values(pkg.contributes.menus) as Array<{ command: string }[]>)
      for (const item of items) expect(ids.has(item.command)).toBe(true);
    expect(pkg.contributes.menus["explorer/context"][0].when).toBe(
      "explorerResourceIsFolder && isWorkspaceTrusted",
    );
    const text = JSON.stringify(pkg.contributes.walkthroughs);
    for (const m of text.matchAll(/command:([A-Za-z.]+)/g)) expect(ids.has(m[1]!)).toBe(true);
  });
});
