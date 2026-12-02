import { beforeEach, expect, test } from "vitest";
import {
  activeRemoteViewing,
  remoteViewingCalloutText,
  useRemoteViewingStatus,
} from "./viewing-store";

beforeEach(() => {
  useRemoteViewingStatus.getState().stopAll();
});

test("tracks one live session per host and clears on stop", () => {
  const store = useRemoteViewingStatus.getState();
  store.start({ serverId: "a", label: "Game", role: "viewer" });
  store.start({ serverId: "a", label: "Game 2", role: "viewer" });
  expect(useRemoteViewingStatus.getState().viewers).toEqual([
    { serverId: "a", label: "Game 2", role: "viewer" },
  ]);
  store.start({ serverId: "b", label: "this computer", role: "host" });
  expect(activeRemoteViewing()).toEqual({ serverId: "a", label: "Game 2", role: "viewer" });
  store.stop("a");
  expect(activeRemoteViewing()).toEqual({ serverId: "b", label: "this computer", role: "host" });
  store.stopAll();
  expect(activeRemoteViewing()).toBeNull();
});

test("the sidebar note reads differently for the viewer and the viewed host", () => {
  expect(remoteViewingCalloutText({ serverId: "a", label: "My Game", role: "viewer" })).toEqual({
    title: "Remote viewing",
    description: "Sharing My Game from your computer.",
  });
  expect(remoteViewingCalloutText({ serverId: "a", label: "this computer", role: "host" })).toEqual(
    {
      title: "Remote viewing",
      description: "A paired device is viewing this computer.",
    },
  );
});
