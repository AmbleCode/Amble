import { afterEach, expect, test } from "vitest";
import { useNativeDesktopSessions } from "./native-session-store";
import { resumeNativeDesktopSession } from "./resume.native";

afterEach(() => useNativeDesktopSessions.setState({ byHost: {} }));

test("entry target survives same-source reopening and resumes without replacing capture", () => {
  const store = useNativeDesktopSessions.getState();
  const target = { serverId: "host-a", workspaceId: "workspace-a", tabId: "draft-a" };
  store.start("host-a", "Computer", { kind: "screen", id: "screen-a" }, target);
  const first = useNativeDesktopSessions.getState().byHost["host-a"];
  store.attach("host-a", first.generation, "session-a");
  store.hide("host-a");
  store.start(
    "host-a",
    "Computer",
    { kind: "screen", id: "screen-a" },
    {
      ...target,
      workspaceId: "unrelated",
      tabId: "agent-b",
    },
  );
  expect(useNativeDesktopSessions.getState().byHost["host-a"].returnTarget).toEqual(target);
  store.hide("host-a");
  expect(resumeNativeDesktopSession("host-a")).toBe(true);
  expect(useNativeDesktopSessions.getState().byHost["host-a"]).toMatchObject({
    generation: first.generation,
    source: first.source,
    sessionId: "session-a",
    visible: true,
    returnTarget: target,
  });
  store.stop("host-a");
  expect(resumeNativeDesktopSession("host-a")).toBe(false);
  expect(useNativeDesktopSessions.getState().byHost).toEqual({});
});

test("host-only and cross-host targets remain Back; a new source captures its own target", () => {
  const { start } = useNativeDesktopSessions.getState();
  start("host-a", "Computer", null, { serverId: "host-b", workspaceId: "b", tabId: "agent-b" });
  expect(useNativeDesktopSessions.getState().byHost["host-a"].returnTarget).toBeNull();
  const target = { serverId: "host-a", workspaceId: "a", tabId: "agent-a" };
  start("host-a", "Computer", { kind: "screen", id: "new" }, target);
  expect(useNativeDesktopSessions.getState().byHost["host-a"].returnTarget).toEqual(target);
});

test("Back keeps the host session and reopening Desktop reattaches to it", () => {
  const { start, attach, hide, show } = useNativeDesktopSessions.getState();
  start("host-a", "Computer", { kind: "screen", id: "screen-a" });
  const first = useNativeDesktopSessions.getState().byHost["host-a"];
  attach("host-a", first.generation, "session-a");

  hide("host-a");
  const hidden = useNativeDesktopSessions.getState().byHost["host-a"];
  expect(hidden).toMatchObject({ sessionId: "session-a", visible: false });

  show("host-a");
  start("host-a", "Computer", { kind: "screen", id: "screen-a" });
  expect(useNativeDesktopSessions.getState().byHost["host-a"]).toMatchObject({
    sessionId: "session-a",
    generation: first.generation,
    visible: true,
  });
});

test("Stop ends the native viewer ownership for only that host", () => {
  const { start, stop } = useNativeDesktopSessions.getState();
  start("host-a", "Computer A", null);
  start("host-b", "Computer B", null);
  stop("host-a");
  expect(useNativeDesktopSessions.getState().byHost["host-a"]).toBeUndefined();
  expect(useNativeDesktopSessions.getState().byHost["host-b"]).toBeDefined();
});

test("a stale session ID cannot attach after a different source replaces the viewer", () => {
  const { start, attach } = useNativeDesktopSessions.getState();
  start("host-a", "Computer", { kind: "screen", id: "screen-a" });
  const first = useNativeDesktopSessions.getState().byHost["host-a"];
  start("host-a", "Computer", { kind: "screen", id: "screen-b" });
  attach("host-a", first.generation, "old-session");
  expect(useNativeDesktopSessions.getState().byHost["host-a"].sessionId).toBeNull();
});

test("stopped generations cannot attach to or stop a restarted host session", () => {
  const { start, attach, stop } = useNativeDesktopSessions.getState();
  start("host-a", "Computer", { kind: "screen", id: "screen-a" });
  const old = useNativeDesktopSessions.getState().byHost["host-a"];
  expect(stop("host-a", old.generation)).toBe(true);
  start("host-a", "Computer", { kind: "screen", id: "screen-a" });
  const current = useNativeDesktopSessions.getState().byHost["host-a"];
  expect(current.generation).toBeGreaterThan(old.generation);
  attach("host-a", old.generation, "retired-session");
  expect(stop("host-a", old.generation)).toBe(false);
  expect(useNativeDesktopSessions.getState().byHost["host-a"]).toEqual(current);
  expect(stop("host-a", current.generation)).toBe(true);
});
