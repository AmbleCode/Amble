/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useSessionStore } from "@/stores/session-store";
import { isBotsHomeHost, type ListedProject } from "./model";
import { useWithoutBotsHome } from "./use-without-bots-home";

const BOT = "bot-0123456789abcdef0123456789abcdef01234567";

function project(viewKey: string, root: string, projectId = viewKey): ListedProject {
  return { viewKey, iconWorkingDir: root, hosts: [{ serverId: "host", projectId }] };
}

function setWorkspaces(rows: Array<{ projectId: string; workspaceDirectory: string }>) {
  const workspaces = new Map(rows.map((row, index) => [`w${index}`, row]));
  useSessionStore.setState({
    sessions: { host: { workspaces } },
  } as unknown as Partial<ReturnType<typeof useSessionStore.getState>>);
}

const initial = useSessionStore.getState();
afterEach(() => useSessionStore.setState(initial, true));

describe("the Bots home folder is hidden from Projects", () => {
  it("drops the Bots storage project and keeps the person's own projects", () => {
    setWorkspaces([
      { projectId: "home", workspaceDirectory: `/Users/me/Bots/${BOT}` },
      { projectId: "app", workspaceDirectory: "/Users/me/code/app" },
    ]);
    const projects = [project("app", "/Users/me/code/app"), project("home", "/Users/me/Bots")];
    const { result } = renderHook(() => useWithoutBotsHome(projects));
    expect(result.current.map((row) => row.viewKey)).toEqual(["app"]);
  });

  it("keeps a person's own project called Bots", () => {
    setWorkspaces([{ projectId: "mine", workspaceDirectory: "/Users/me/Bots/website" }]);
    const projects = [project("mine", "/Users/me/Bots")];
    const { result } = renderHook(() => useWithoutBotsHome(projects));
    expect(result.current).toBe(projects);
  });

  it("returns the same list when nothing is hidden, and updates when Bot storage appears", () => {
    setWorkspaces([]);
    const projects = [project("home", "/Users/me/Bots"), project("app", "/Users/me/code/app")];
    const { result } = renderHook(() => useWithoutBotsHome(projects));
    expect(result.current).toBe(projects);
    act(() => setWorkspaces([{ projectId: "home", workspaceDirectory: `/Users/me/Bots/${BOT}` }]));
    expect(result.current.map((row) => row.viewKey)).toEqual(["app"]);
  });

  it("hides an earlier Bots home and one computer's copy in the Projects screen", () => {
    setWorkspaces([]);
    const projects = [project("old", "C:\\Users\\me\\song\\Chords\\")];
    const { result } = renderHook(() => useWithoutBotsHome(projects));
    expect(result.current).toEqual([]);
    expect(
      isBotsHomeHost({
        repoRoot: "/Users/me/Bots",
        workspaces: [{ workspaceDirectory: `/Users/me/Bots/${BOT}` }],
      }),
    ).toBe(true);
    expect(isBotsHomeHost({ repoRoot: "/Users/me/Bots", workspaces: [] })).toBe(false);
  });
});
